import { randomInt } from 'node:crypto';
import {
  drawNews,
  judgeDeadline,
  MARKET_ROUND_MS,
  MARKET_ROUNDS,
  INTERMISSION_MS,
  moveWorth,
} from '@auction/core';
import { schema } from '@auction/database';
import { itemSnapshotSchema, type MarketView, type SellStake } from '@auction/shared';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { AppError } from '../errors.ts';
import type { Change, Match, MatchItem, Room, Transaction } from './match.ts';

const { ledgerEntries, marketNews, matches, matchItems, ownerships, stakePrices, stakeSales } =
  schema;
const { wallets } = schema;

/*
 * The rounds after the auction. Prices are drawn at the moment they change and saved then, so the
 * future does not exist anywhere before it happens. As in match.ts, the room must be locked.
 */

/** Unlike Math.random, nobody can work out the next number from earlier ones. */
export const secureRandom = () => randomInt(2 ** 32) / 2 ** 32;

export interface OwnedStake {
  item: MatchItem;
  percent: number;
  ownerId: string;
  paid: number;
  /** At the auction, then after each round that has happened. Never empty. */
  worths: number[];
  sale: { round: number; amount: number } | null;
}
const worthNow = (stake: OwnedStake) => stake.worths.at(-1) as number;
/** What the owner got for the stake or, if they still hold it, what it is worth. */
export const valueOf = (stake: OwnedStake) => stake.sale?.amount ?? worthNow(stake);

export async function loadStakes(tx: Transaction, matchId: string): Promise<OwnedStake[]> {
  const rows = await tx
    .select({
      item: matchItems,
      ownerId: ownerships.userId,
      paid: ownerships.purchasePrice,
      sale: { round: stakeSales.round, amount: stakeSales.amount },
    })
    .from(matchItems)
    .innerJoin(ownerships, eq(ownerships.matchItemId, matchItems.id))
    .leftJoin(stakeSales, eq(stakeSales.matchItemId, matchItems.id))
    .where(and(eq(matchItems.matchId, matchId), isNotNull(matchItems.stakePercent)))
    .orderBy(asc(matchItems.sequenceNumber));
  const prices = await tx
    .select({ itemId: stakePrices.matchItemId, worth: stakePrices.worth })
    .from(stakePrices)
    .innerJoin(matchItems, eq(stakePrices.matchItemId, matchItems.id))
    .where(eq(matchItems.matchId, matchId))
    .orderBy(asc(stakePrices.round));
  return rows.flatMap(({ item, ...row }) =>
    item.stakePercent === null || item.stakeWorth === null
      ? []
      : [
          {
            ...row,
            item,
            percent: item.stakePercent,
            worths: [
              item.stakeWorth,
              ...prices.filter((p) => p.itemId === item.id).map((p) => p.worth),
            ],
          },
        ],
  );
}

async function publishNews(tx: Transaction, stakes: OwnedStake[], round: number) {
  const held = stakes
    .filter((stake) => !stake.sale)
    .map(({ item }) => ({ id: item.id, name: itemSnapshotSchema.parse(item.snapshot).name }));
  await tx.insert(marketNews).values(
    drawNews(held, secureRandom).map(({ company, kind, headline }) => ({
      matchItemId: company.id,
      round,
      kind,
      headline,
    })),
  );
}

/** Opens the market after the last item. Returns nothing when nobody bought a stake. */
export async function openMarket(
  tx: Transaction,
  room: Room,
  match: Match,
  now: number,
): Promise<Change[]> {
  const stakes = await loadStakes(tx, match.id);
  if (stakes.length === 0) return [];
  const paused = room.status === 'PAUSED';
  await tx
    .update(matches)
    .set({
      marketRound: 0,
      // From here on this means that the market closes early.
      ending: false,
      nextItemAt: paused ? null : new Date(now + MARKET_ROUND_MS),
      pausedRemainingMs: paused ? MARKET_ROUND_MS : null,
    })
    .where(eq(matches.id, match.id));
  await publishNews(tx, stakes, 1);
  return [{ type: 'market_opened', payload: { matchId: match.id } }];
}

/** Does whatever is due in the market. `over` means that the match is finished. */
export async function advanceMarket(
  tx: Transaction,
  match: Match,
  now: number,
): Promise<{ changes: Change[]; over: boolean }> {
  const due = judgeDeadline(match.nextItemAt?.getTime() ?? now, now);
  if (due.action === 'WAIT') return { changes: [], over: false };
  // The server was away, so players could not react to the news.
  if (due.action === 'REOPEN') {
    return { changes: [await moveMarketDeadline(tx, match, due.deadlineAt)], over: false };
  }
  const stakes = await loadStakes(tx, match.id);
  if (stakes.every((stake) => stake.sale)) return { changes: [], over: true };

  const round = (match.marketRound ?? 0) + 1;
  const news = await loadNews(tx, match.id, round);
  await tx.insert(stakePrices).values(
    // Sold stakes keep moving, so that everyone can see whether selling was a good idea.
    stakes.map((stake) => {
      const kind = news.find((n) => n.matchItemId === stake.item.id)?.kind ?? null;
      const worth = moveWorth(worthNow(stake), kind, secureRandom);
      return { matchItemId: stake.item.id, round, worth };
    }),
  );
  const over = match.ending || round >= MARKET_ROUNDS;
  await tx
    .update(matches)
    .set({ marketRound: round, nextItemAt: new Date(now + MARKET_ROUND_MS) })
    .where(eq(matches.id, match.id));
  if (!over) await publishNews(tx, stakes, round + 1);
  return { changes: [{ type: 'market_moved', payload: { round } }], over };
}

export async function moveMarketDeadline(
  tx: Transaction,
  match: Match,
  deadline: number,
): Promise<Change> {
  const deadlineAt = new Date(deadline);
  await tx.update(matches).set({ nextItemAt: deadlineAt }).where(eq(matches.id, match.id));
  return { type: 'timer_extended', payload: { deadlineAt, reason: 'outage' } };
}

/** Sells a whole stake at the current price. The caller checks that the player has a seat. */
export async function sellStake(
  tx: Transaction,
  room: Room,
  match: Match,
  userId: string,
  { matchItemId, worth }: SellStake,
  now: number,
): Promise<Change[]> {
  const refuse = (message: string) => new AppError(409, 'NOT_FOR_SALE', message);
  if (match.marketRound === null) throw refuse('The market is not open.');
  const stakes = await loadStakes(tx, match.id);
  const stake = stakes.find((s) => s.item.id === matchItemId && s.ownerId === userId);
  if (!stake) throw refuse('That stake is not yours.');
  // A second click changes nothing.
  if (stake.sale) return [];
  if (room.status === 'PAUSED') throw refuse('The host paused the market.');
  if (!match.nextItemAt || now >= match.nextItemAt.getTime()) {
    throw refuse('The prices are changing. Look at the new price first.');
  }
  const amount = worthNow(stake);
  if (worth !== amount) throw refuse('The price has just changed. Look at the new price first.');

  await tx
    .insert(stakeSales)
    .values({ matchItemId, round: match.marketRound, amount, soldAt: new Date(now) });
  const [wallet] = await tx
    .update(wallets)
    .set({ saleIncome: sql`${wallets.saleIncome} + ${amount}` })
    .where(and(eq(wallets.matchId, match.id), eq(wallets.userId, userId)))
    .returning();
  if (!wallet) throw new Error(`No wallet for ${userId} in match ${match.id}`);
  await tx.insert(ledgerEntries).values({
    walletId: wallet.id,
    type: 'STAKE_SALE',
    amount,
    matchItemId,
    idempotencyKey: `sale:${matchItemId}`,
  });
  // Nothing is left to wait for once everything has been sold.
  if (stakes.every((s) => s === stake || s.sale)) {
    const soon = new Date(Math.min(match.nextItemAt.getTime(), now + INTERMISSION_MS));
    await tx.update(matches).set({ nextItemAt: soon }).where(eq(matches.id, match.id));
  }
  return [{ type: 'stake_sold', payload: { matchItemId, userId, amount } }];
}

const loadNews = (tx: Transaction, matchId: string, round: number) =>
  tx
    .select({
      matchItemId: marketNews.matchItemId,
      kind: marketNews.kind,
      headline: marketNews.headline,
    })
    .from(marketNews)
    .innerJoin(matchItems, eq(marketNews.matchItemId, matchItems.id))
    .where(and(eq(matchItems.matchId, matchId), eq(marketNews.round, round)))
    .orderBy(asc(matchItems.sequenceNumber));

export async function loadMarketView(tx: Transaction, match: Match): Promise<MarketView | null> {
  if (match.marketRound === null) return null;
  return {
    round: match.marketRound,
    rounds: MARKET_ROUNDS,
    // What the next prices will react to. The prices themselves have not been drawn yet.
    news: await loadNews(tx, match.id, match.marketRound + 1),
    stakes: (await loadStakes(tx, match.id)).map(
      ({ item, percent, ownerId, paid, worths, sale }) => ({
        id: item.id,
        snapshot: itemSnapshotSchema.parse(item.snapshot),
        percent,
        ownerId,
        paid,
        worths,
        sale,
      }),
    ),
  };
}
