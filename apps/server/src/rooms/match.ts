import {
  availableCredits,
  deadlineAfterPause,
  deadlineAfterRestart,
  INTERMISSION_MS,
  judgeBid,
  judgeDeadline,
  drawStake,
  minimumNextBid,
  rankPlayers,
  type OpenItem,
  remainingAtPause,
  type Rules,
} from '@auction/core';
import { type Database, schema } from '@auction/database';
import {
  auctionConfigSchema,
  type AuctionConfig,
  avatarKeySchema,
  type BidRejectionCode,
  type BidReply,
  type ItemSnapshot,
  itemSnapshotSchema,
  type MatchPlayer,
  type MatchResults,
  type MatchView,
  type PlaceBid,
  type RoomEventType,
  type SellStake,
} from '@auction/shared';
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import { AppError } from '../errors.ts';
import {
  advanceMarket,
  loadMarketView,
  loadStakes,
  moveMarketDeadline,
  openMarket,
  secureRandom,
  sellStake,
  valueOf,
} from './market.ts';

const {
  bids,
  catalogueItems,
  categories,
  ledgerEntries,
  matches,
  matchItems,
  ownerships,
  roomMembers,
  rooms,
  users,
  wallets,
} = schema;

export type Transaction = Parameters<Parameters<Database['db']['transaction']>[0]>[0];
export type Room = typeof rooms.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type MatchItem = typeof matchItems.$inferSelect;

export interface Change {
  type: RoomEventType;
  payload: Record<string, unknown>;
}

/*
 * Every function here that takes a Room must run inside a transaction that holds the lock on that
 * room's row. That lock is what puts bids, timers and host actions in one order.
 */

const toRules = (config: AuctionConfig): Rules => ({
  timerMs: config.timerSeconds * 1000,
  increment: config.defaultBidIncrement,
  antiSniping: {
    enabled: config.antiSniping.enabled,
    windowMs: config.antiSniping.triggerWindowSeconds * 1000,
    extensionMs: config.antiSniping.extensionSeconds * 1000,
    maxTotalMs: config.antiSniping.maxTotalExtensionSeconds * 1000,
  },
});
const rulesOf = (match: Match) => toRules(auctionConfigSchema.parse(match.config));

/** Items a match with these settings could sell. */
const isEligible = (config: AuctionConfig) =>
  and(
    eq(catalogueItems.status, 'PUBLISHED'),
    config.categorySlug ? eq(categories.slug, config.categorySlug) : undefined,
  );

export async function countEligibleItems(tx: Transaction, config: AuctionConfig) {
  const [found] = await tx
    .select({ total: count() })
    .from(catalogueItems)
    .innerJoin(categories, eq(catalogueItems.categoryId, categories.id))
    .where(isEligible(config));
  return found?.total ?? 0;
}

async function findMatch(tx: Transaction, roomId: string) {
  const [match] = await tx.select().from(matches).where(eq(matches.roomId, roomId));
  return match;
}

async function requireMatch(tx: Transaction, room: Room) {
  const match = await findMatch(tx, room.id);
  if (!match || (room.status !== 'IN_PROGRESS' && room.status !== 'PAUSED')) {
    throw new AppError(409, 'NOT_IN_PROGRESS', 'The auction is not running.');
  }
  return match;
}

async function findOpenItem(tx: Transaction, matchId: string) {
  const [item] = await tx
    .select()
    .from(matchItems)
    .where(and(eq(matchItems.matchId, matchId), eq(matchItems.status, 'IN_AUCTION')));
  return item;
}

async function findHighestBid(tx: Transaction, itemId: string) {
  const [bid] = await tx
    .select()
    .from(bids)
    .where(eq(bids.matchItemId, itemId))
    .orderBy(desc(bids.sequenceNumber))
    .limit(1);
  return bid;
}

async function requireWallet(tx: Transaction, matchId: string, userId: string) {
  const [wallet] = await tx
    .select()
    .from(wallets)
    .where(and(eq(wallets.matchId, matchId), eq(wallets.userId, userId)));
  if (!wallet) throw new Error(`No wallet for ${userId} in match ${matchId}`);
  return wallet;
}

export async function startMatch(
  tx: Transaction,
  room: Room,
  playerIds: string[],
  now: number,
): Promise<Change[]> {
  const config = auctionConfigSchema.parse(room.config);
  const chosen = await tx
    .select({ item: catalogueItems, category: { slug: categories.slug, name: categories.name } })
    .from(catalogueItems)
    .innerJoin(categories, eq(catalogueItems.categoryId, categories.id))
    .where(isEligible(config))
    .orderBy(sql`random()`)
    .limit(config.itemCount);
  if (chosen.length < config.itemCount) {
    throw new AppError(
      409,
      'NOT_READY',
      `Only ${chosen.length} items are available now. Choose fewer in the settings.`,
    );
  }
  const [match] = await tx.insert(matches).values({ roomId: room.id, config }).returning();
  if (!match) throw new Error('The match was not created');
  await tx.insert(matchItems).values(
    chosen.map(({ item, category }, index) => {
      const { percent, worth, openingBid } = drawStake({
        // In the catalogue the price stands for the size of the company.
        size: item.startingPrice,
        players: playerIds.length,
        itemCount: config.itemCount,
        budget: config.startingBudget,
        minimumOpeningBid: config.minimumStartingPrice,
        random: secureRandom,
      });
      return {
        matchId: match.id,
        catalogueItemId: item.id,
        sequenceNumber: index + 1,
        startingPrice: openingBid,
        stakePercent: percent,
        stakeWorth: worth,
        snapshot: {
          slug: item.slug,
          name: item.name,
          description: item.description,
          category,
          imageUrl: item.imageKey ? `/items/${item.imageKey}` : null,
          tags: item.tags,
          attributes: item.metadata,
        } satisfies ItemSnapshot,
      };
    }),
  );
  const created = await tx
    .insert(wallets)
    .values(
      playerIds.map((userId) => ({
        matchId: match.id,
        userId,
        startingBudget: config.startingBudget,
      })),
    )
    .returning({ id: wallets.id });
  await tx.insert(ledgerEntries).values(
    created.map(({ id }) => ({
      walletId: id,
      type: 'MATCH_BUDGET_GRANT' as const,
      amount: config.startingBudget,
      idempotencyKey: `grant:${id}`,
    })),
  );
  await tx
    .update(rooms)
    .set({ status: 'IN_PROGRESS', startedAt: new Date(now) })
    .where(eq(rooms.id, room.id));
  const opened = await openNextItem(tx, match, now);
  return [{ type: 'auction_started', payload: { matchId: match.id } }, ...opened];
}

/** Opens the next item. Returns nothing when there are no more. */
async function openNextItem(tx: Transaction, match: Match, now: number): Promise<Change[]> {
  const [next] = await tx
    .select()
    .from(matchItems)
    .where(and(eq(matchItems.matchId, match.id), eq(matchItems.status, 'SELECTED_FOR_MATCH')))
    .orderBy(asc(matchItems.sequenceNumber))
    .limit(1);
  if (!next) return [];
  await tx
    .update(matchItems)
    .set({
      status: 'IN_AUCTION',
      openedAt: new Date(now),
      deadlineAt: new Date(now + rulesOf(match).timerMs),
    })
    .where(eq(matchItems.id, next.id));
  await tx.update(matches).set({ nextItemAt: null }).where(eq(matches.id, match.id));
  return [{ type: 'item_opened', payload: { matchItemId: next.id, number: next.sequenceNumber } }];
}

const rejections: Record<BidRejectionCode, string> = {
  NOT_IN_ROOM: 'You are not playing in this auction.',
  ROOM_NOT_IN_PROGRESS: 'The auction is not running right now.',
  ITEM_NOT_ACTIVE: 'Bidding on that item has closed.',
  BID_TOO_LOW: 'Your bid is below the minimum next bid.',
  INVALID_INCREMENT: 'Your bid does not raise the highest bid by enough.',
  INSUFFICIENT_BUDGET: 'You do not have enough credits for that bid.',
  BID_AFTER_DEADLINE: 'Time ran out before your bid arrived.',
  DUPLICATE_REQUEST: 'That request was already used for a different bid.',
  RATE_LIMITED: 'You are bidding too quickly. Wait a moment.',
  USER_NOT_ELIGIBLE: 'You cannot bid now. You may already have the highest bid.',
  SERVER_BUSY: 'The server is busy. Your bid was not placed.',
};
export const rejectBid = (code: BidRejectionCode): BidReply => ({
  ok: false,
  code,
  message: rejections[code],
});

export async function placeBid(
  tx: Transaction,
  room: Room,
  userId: string,
  request: PlaceBid,
  receivedAt: number,
): Promise<{ reply: BidReply; changes: Change[] }> {
  const reject = (code: BidRejectionCode) => ({ reply: rejectBid(code), changes: [] });
  const { matchItemId, amount, clientRequestId } = request;

  // A repeated request gets its original answer, whatever has happened since.
  const [earlier] = await tx
    .select()
    .from(bids)
    .where(and(eq(bids.userId, userId), eq(bids.clientRequestId, clientRequestId)));
  if (earlier) {
    if (earlier.matchItemId !== matchItemId || earlier.amount !== amount) {
      return reject('DUPLICATE_REQUEST');
    }
    return { reply: { ok: true, bidId: earlier.id, amount }, changes: [] };
  }

  const [seat] = await tx
    .select({ active: roomMembers.active, status: users.status })
    .from(roomMembers)
    .innerJoin(users, eq(roomMembers.userId, users.id))
    .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, userId)));
  if (!seat?.active) return reject('NOT_IN_ROOM');
  if (seat.status !== 'ACTIVE') return reject('USER_NOT_ELIGIBLE');
  const match = await findMatch(tx, room.id);
  if (!match || room.status !== 'IN_PROGRESS') return reject('ROOM_NOT_IN_PROGRESS');
  const item = await findOpenItem(tx, match.id);
  if (!item?.deadlineAt || item.id !== matchItemId) return reject('ITEM_NOT_ACTIVE');

  const highest = await findHighestBid(tx, item.id);
  const wallet = await requireWallet(tx, match.id, userId);
  const judgement = judgeBid({
    item: {
      startingPrice: item.startingPrice,
      leader: highest ?? null,
      deadlineAt: item.deadlineAt.getTime(),
      extendedMs: item.extendedMs,
    } satisfies OpenItem,
    rules: rulesOf(match),
    wallet: {
      startingBudget: wallet.startingBudget,
      spent: wallet.completedSpend,
      reserved: wallet.reservedAmount,
    },
    userId,
    amount,
    receivedAt,
  });
  if (!judgement.accepted) return reject(judgement.code);

  if (highest) await releaseReservation(tx, match.id, highest);
  const [bid] = await tx
    .insert(bids)
    .values({
      matchItemId: item.id,
      userId,
      amount,
      sequenceNumber: (highest?.sequenceNumber ?? 0) + 1,
      clientRequestId,
      acceptedAt: new Date(receivedAt),
    })
    .returning();
  if (!bid) throw new Error('The bid was not saved');
  await tx
    .update(wallets)
    .set({ reservedAmount: sql`${wallets.reservedAmount} + ${amount}` })
    .where(eq(wallets.id, wallet.id));
  await tx.insert(ledgerEntries).values({
    walletId: wallet.id,
    type: 'BID_RESERVATION',
    amount,
    matchItemId: item.id,
    idempotencyKey: `reserve:${bid.id}`,
  });
  const deadlineAt = new Date(judgement.deadlineAt);
  const changes: Change[] = [
    {
      type: 'bid_accepted',
      payload: { matchItemId: item.id, bidId: bid.id, userId, amount, deadlineAt },
    },
  ];
  if (judgement.addedMs > 0) {
    await tx
      .update(matchItems)
      .set({ deadlineAt, extendedMs: judgement.extendedMs })
      .where(eq(matchItems.id, item.id));
    changes.push({
      type: 'timer_extended',
      payload: { matchItemId: item.id, addedMs: judgement.addedMs, deadlineAt, reason: 'late_bid' },
    });
  }
  return { reply: { ok: true, bidId: bid.id, amount }, changes };
}

async function releaseReservation(tx: Transaction, matchId: string, bid: typeof bids.$inferSelect) {
  const wallet = await requireWallet(tx, matchId, bid.userId);
  await tx
    .update(wallets)
    .set({ reservedAmount: sql`${wallets.reservedAmount} - ${bid.amount}` })
    .where(eq(wallets.id, wallet.id));
  await tx.insert(ledgerEntries).values({
    walletId: wallet.id,
    type: 'BID_RESERVATION_RELEASE',
    amount: bid.amount,
    matchItemId: bid.matchItemId,
    idempotencyKey: `release:${bid.id}`,
  });
  return wallet;
}

/** Closes the open item: the highest bidder pays and owns it, or it stays unsold. */
async function settleItem(
  tx: Transaction,
  match: Match,
  item: MatchItem,
  now: number,
  reason: 'time' | 'skipped',
): Promise<Change> {
  const highest = await findHighestBid(tx, item.id);
  await tx
    .update(matchItems)
    .set({
      status: highest ? 'SOLD' : 'UNSOLD',
      soldPrice: highest?.amount ?? null,
      closedAt: new Date(now),
      deadlineAt: null,
    })
    .where(eq(matchItems.id, item.id));
  await tx
    .update(matches)
    .set({ nextItemAt: new Date(now + INTERMISSION_MS) })
    .where(eq(matches.id, match.id));
  if (!highest) return { type: 'item_unsold', payload: { matchItemId: item.id, reason } };

  const { userId, amount } = highest;
  const wallet = await releaseReservation(tx, match.id, highest);
  await tx
    .update(wallets)
    .set({ completedSpend: sql`${wallets.completedSpend} + ${amount}` })
    .where(eq(wallets.id, wallet.id));
  // The unique key and the unique owner make a second sale of the same item impossible.
  await tx.insert(ledgerEntries).values({
    walletId: wallet.id,
    type: 'ITEM_PURCHASE',
    amount,
    matchItemId: item.id,
    idempotencyKey: `purchase:${item.id}`,
  });
  await tx
    .insert(ownerships)
    .values({ matchId: match.id, matchItemId: item.id, userId, purchasePrice: amount });
  return { type: 'item_sold', payload: { matchItemId: item.id, userId, amount } };
}

async function completeMatch(tx: Transaction, room: Room, match: Match, now: number) {
  const completedAt = new Date(now);
  await tx
    .update(matches)
    .set({ completedAt, nextItemAt: null, pausedRemainingMs: null })
    .where(eq(matches.id, match.id));
  await tx
    .update(rooms)
    .set({ status: 'COMPLETED', joinCode: null, completedAt })
    .where(eq(rooms.id, room.id));
  await tx.update(roomMembers).set({ active: false }).where(eq(roomMembers.roomId, room.id));
  return { type: 'auction_completed', payload: { matchId: match.id } } satisfies Change;
}

/** Does whatever is due now. Safe to call at any time and any number of times. */
export async function advanceMatch(tx: Transaction, room: Room, now: number): Promise<Change[]> {
  if (room.status !== 'IN_PROGRESS') return [];
  const match = await requireMatch(tx, room);
  if (match.marketRound !== null) {
    const { changes, over } = await advanceMarket(tx, match, now);
    return over ? [...changes, await completeMatch(tx, room, match, now)] : changes;
  }
  const item = await findOpenItem(tx, match.id);
  if (item?.deadlineAt) {
    const due = judgeDeadline(item.deadlineAt.getTime(), now);
    if (due.action === 'WAIT') return [];
    if (due.action === 'REOPEN') return [await moveDeadline(tx, item, due.deadlineAt, 'outage')];
    return [await settleItem(tx, match, item, now, 'time')];
  }
  if (match.nextItemAt && now < match.nextItemAt.getTime()) return [];
  const opened = match.ending ? [] : await openNextItem(tx, match, now);
  return opened.length > 0 ? opened : finishAuction(tx, room, match, now);
}

/** After the last item: the market, or the end if nobody bought anything. */
async function finishAuction(tx: Transaction, room: Room, match: Match, now: number) {
  const opened = await openMarket(tx, room, match, now);
  return opened.length > 0 ? opened : [await completeMatch(tx, room, match, now)];
}

export async function sell(
  tx: Transaction,
  room: Room,
  userId: string,
  stake: SellStake,
  now: number,
): Promise<Change[]> {
  return sellStake(tx, room, await requireMatch(tx, room), userId, stake, now);
}

async function moveDeadline(tx: Transaction, item: MatchItem, deadline: number, reason: string) {
  const deadlineAt = new Date(deadline);
  await tx.update(matchItems).set({ deadlineAt }).where(eq(matchItems.id, item.id));
  return {
    type: 'timer_extended',
    payload: { matchItemId: item.id, deadlineAt, reason },
  } satisfies Change;
}

/** Runs once per running match when the server starts, so players have time to come back. */
export async function recoverMatch(tx: Transaction, room: Room, now: number): Promise<Change[]> {
  if (room.status !== 'IN_PROGRESS') return [];
  const match = await requireMatch(tx, room);
  if (match.marketRound !== null && match.nextItemAt) {
    const due = match.nextItemAt.getTime();
    const later = deadlineAfterRestart(due, now);
    return later === due ? [] : [await moveMarketDeadline(tx, match, later)];
  }
  const item = await findOpenItem(tx, match.id);
  if (!item?.deadlineAt) return [];
  const before = item.deadlineAt.getTime();
  const after = deadlineAfterRestart(before, now);
  return after === before ? [] : [await moveDeadline(tx, item, after, 'outage')];
}

export async function pauseMatch(
  tx: Transaction,
  room: Room,
  userId: string,
  now: number,
): Promise<Change[]> {
  const match = await requireMatch(tx, room);
  if (room.status === 'PAUSED') return [];
  const item = await findOpenItem(tx, match.id);
  const dueAt = (item?.deadlineAt ?? match.nextItemAt)?.getTime() ?? now;
  // Too late to pause something that is already over.
  if (now >= dueAt) return advanceMatch(tx, room, now);
  const remainingMs = remainingAtPause(dueAt, now);
  await tx
    .update(matches)
    .set({ pausedRemainingMs: remainingMs, nextItemAt: null })
    .where(eq(matches.id, match.id));
  if (item) {
    await tx.update(matchItems).set({ deadlineAt: null }).where(eq(matchItems.id, item.id));
  }
  await tx.update(rooms).set({ status: 'PAUSED' }).where(eq(rooms.id, room.id));
  return [{ type: 'auction_paused', payload: { userId, remainingMs } }];
}

export async function resumeMatch(
  tx: Transaction,
  room: Room,
  userId: string,
  now: number,
): Promise<Change[]> {
  const match = await requireMatch(tx, room);
  if (room.status !== 'PAUSED') return [];
  const item = await findOpenItem(tx, match.id);
  const dueAt = new Date(deadlineAfterPause(match.pausedRemainingMs ?? 0, now));
  await tx
    .update(matches)
    .set({ pausedRemainingMs: null, nextItemAt: item ? null : dueAt })
    .where(eq(matches.id, match.id));
  if (item) {
    await tx.update(matchItems).set({ deadlineAt: dueAt }).where(eq(matchItems.id, item.id));
  }
  await tx.update(rooms).set({ status: 'IN_PROGRESS' }).where(eq(rooms.id, room.id));
  return [{ type: 'auction_resumed', payload: { userId, dueAt } }];
}

/** Only for items without bids, because the host may be bidding too. */
export async function skipItem(
  tx: Transaction,
  room: Room,
  matchItemId: string,
  now: number,
): Promise<Change[]> {
  const match = await requireMatch(tx, room);
  if (room.status !== 'IN_PROGRESS') {
    throw new AppError(409, 'NOT_IN_PROGRESS', 'Resume the auction before skipping.');
  }
  const item = await findOpenItem(tx, match.id);
  if (item?.id !== matchItemId) return [];
  if (await findHighestBid(tx, item.id)) {
    throw new AppError(409, 'ITEM_HAS_BIDS', 'An item with bids cannot be skipped.');
  }
  return [await settleItem(tx, match, item, now, 'skipped')];
}

/**
 * The open item, or the current market round, still finishes normally, because the host is a player
 * too and must not be able to stop at the moment that suits them best.
 */
export async function endMatch(
  tx: Transaction,
  room: Room,
  userId: string,
  now: number,
): Promise<Change[]> {
  const match = await requireMatch(tx, room);
  const item = await findOpenItem(tx, match.id);
  if (!item && match.marketRound === null) return finishAuction(tx, room, match, now);
  if (match.ending) return [];
  await tx.update(matches).set({ ending: true }).where(eq(matches.id, match.id));
  return [{ type: 'auction_ending', payload: { userId } }];
}

/** Stops a match that everyone has abandoned. Finished sales stand, and the open bid is released. */
export async function abandonMatch(tx: Transaction, room: Room, now: number): Promise<Change[]> {
  const match = await requireMatch(tx, room);
  const changes: Change[] = [];
  const item = await findOpenItem(tx, match.id);
  if (item) {
    const highest = await findHighestBid(tx, item.id);
    if (highest) await releaseReservation(tx, match.id, highest);
    await tx
      .update(matchItems)
      .set({ status: 'UNSOLD', deadlineAt: null, closedAt: new Date(now) })
      .where(eq(matchItems.id, item.id));
    changes.push({ type: 'item_unsold', payload: { matchItemId: item.id, reason: 'abandoned' } });
  }
  return [...changes, await completeMatch(tx, room, match, now)];
}

async function loadPlayers(tx: Transaction, match: Match): Promise<MatchPlayer[]> {
  const rows = await tx
    .select({
      userId: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarKey: users.avatarKey,
      active: roomMembers.active,
      disconnectedAt: roomMembers.disconnectedAt,
      leftAt: roomMembers.leftAt,
      startingBudget: wallets.startingBudget,
      spent: wallets.completedSpend,
      reserved: wallets.reservedAmount,
      earned: wallets.saleIncome,
      itemsWon: sql<number>`(select count(*)::int from ${ownerships} where ${ownerships.matchId} = ${wallets.matchId} and ${ownerships.userId} = ${wallets.userId})`,
    })
    .from(wallets)
    .innerJoin(users, eq(wallets.userId, users.id))
    .innerJoin(
      roomMembers,
      and(eq(roomMembers.userId, wallets.userId), eq(roomMembers.roomId, match.roomId)),
    )
    .where(eq(wallets.matchId, match.id))
    .orderBy(asc(roomMembers.joinedAt), asc(roomMembers.id));
  return rows.map(({ active, disconnectedAt, leftAt, avatarKey, ...row }) => ({
    ...row,
    avatarKey: avatarKeySchema.catch('star').parse(avatarKey),
    connected: active && disconnectedAt === null,
    left: leftAt !== null,
    available: availableCredits(row) + row.earned,
  }));
}

const toMatchItem = (item: MatchItem) => ({
  id: item.id,
  number: item.sequenceNumber,
  startingPrice: item.startingPrice,
  snapshot: itemSnapshotSchema.parse(item.snapshot),
  stake:
    item.stakePercent !== null && item.stakeWorth !== null
      ? { percent: item.stakePercent, worth: item.stakeWorth }
      : null,
});

export async function loadMatchView(tx: Transaction, room: Room): Promise<MatchView | null> {
  const match = await findMatch(tx, room.id);
  if (!match) return null;
  // The open item, or else the one that closed last.
  const [item] = await tx
    .select()
    .from(matchItems)
    .where(and(eq(matchItems.matchId, match.id), ne(matchItems.status, 'SELECTED_FOR_MATCH')))
    .orderBy(desc(matchItems.sequenceNumber))
    .limit(1);
  if (!item || item.status === 'SELECTED_FOR_MATCH') throw new Error('A match has no item');
  const [total] = await tx
    .select({ items: count() })
    .from(matchItems)
    .where(eq(matchItems.matchId, match.id));
  const recent = await tx
    .select({ bid: bids, displayName: users.displayName })
    .from(bids)
    .innerJoin(users, eq(bids.userId, users.id))
    .where(eq(bids.matchItemId, item.id))
    .orderBy(desc(bids.sequenceNumber))
    .limit(20);
  return {
    id: match.id,
    itemCount: total?.items ?? 0,
    item: {
      ...toMatchItem(item),
      status: item.status,
      bids: recent.map(({ bid, displayName }) => ({
        id: bid.id,
        sequence: bid.sequenceNumber,
        userId: bid.userId,
        displayName,
        amount: bid.amount,
        acceptedAt: bid.acceptedAt.toISOString(),
      })),
      minimumNextBid: minimumNextBid(
        { startingPrice: item.startingPrice, leader: recent[0]?.bid ?? null },
        rulesOf(match),
      ),
    },
    market: await loadMarketView(tx, match),
    dueAt: (item.deadlineAt ?? match.nextItemAt)?.toISOString() ?? null,
    pausedRemainingMs: match.pausedRemainingMs,
    ending: match.ending,
    players: await loadPlayers(tx, match),
  };
}

export async function hasPlayed(tx: Transaction, roomId: string, userId: string) {
  const [wallet] = await tx
    .select({ id: wallets.id })
    .from(wallets)
    .innerJoin(matches, eq(wallets.matchId, matches.id))
    .where(and(eq(matches.roomId, roomId), eq(wallets.userId, userId)));
  return Boolean(wallet);
}

/** Null unless the match is finished. The caller checks who is asking. */
export async function loadResults(tx: Transaction, matchId: string): Promise<MatchResults | null> {
  const [found] = await tx
    .select({ match: matches, roomName: rooms.name })
    .from(matches)
    .innerJoin(rooms, eq(matches.roomId, rooms.id))
    .where(eq(matches.id, matchId));
  if (!found?.match.completedAt) return null;
  const { match, roomName } = found;
  const items = await tx
    .select({ item: matchItems, ownerId: ownerships.userId, price: ownerships.purchasePrice })
    .from(matchItems)
    .leftJoin(ownerships, eq(ownerships.matchItemId, matchItems.id))
    .where(eq(matchItems.matchId, matchId))
    .orderBy(asc(matchItems.sequenceNumber));
  const stakes = new Map((await loadStakes(tx, matchId)).map((stake) => [stake.item.id, stake]));
  /** Older matches had secret values instead of stakes, and the oldest had neither. */
  const finished = (item: MatchItem) => {
    const stake = stakes.get(item.id);
    return {
      ...toMatchItem(item),
      value: stake ? valueOf(stake) : (item.stakeWorth ?? item.hiddenValue),
    };
  };
  const withStatus = (status: MatchItem['status']) =>
    items.filter(({ item }) => item.status === status).map(({ item }) => finished(item));
  const hasValues = items.every(({ item }) => finished(item).value !== null);
  const marketOf = (item: MatchItem) => {
    const stake = stakes.get(item.id);
    return stake ? { percent: stake.percent, worths: stake.worths, sale: stake.sale } : null;
  };
  const players = (await loadPlayers(tx, match)).map((player) => {
    const purchases = items.flatMap(({ item, ownerId, price }) =>
      ownerId === player.userId && price !== null
        ? [{ ...finished(item), price, market: marketOf(item) }]
        : [],
    );
    return {
      player: { ...player, purchases },
      creditsLeft: player.available - player.earned,
      itemValue: purchases.reduce((sum, { value }) => sum + (value ?? 0), 0),
    };
  });
  return {
    matchId,
    roomName,
    startedAt: match.startedAt.toISOString(),
    completedAt: found.match.completedAt.toISOString(),
    players: hasValues
      ? rankPlayers(players).map(({ player, itemValue, total, place }) => ({
          ...player,
          outcome: { place, itemValue, total, profit: itemValue - player.spent },
        }))
      : players.map(({ player }) => ({ ...player, outcome: null })),
    unsold: withStatus('UNSOLD'),
    notOffered: withStatus('SELECTED_FOR_MATCH'),
  };
}
