import { randomUUID } from 'node:crypto';
import { INTERMISSION_MS, MIN_RESUME_MS, OUTAGE_MS, RECOVERY_MS } from '@auction/core';
import { schema, seedCatalogue } from '@auction/database';
import { createRoomService, GRACE } from '@auction/server/rooms';
import {
  auctionConfigSchema,
  type BidHistory,
  type BidReply,
  type Ledger,
  type MatchHistory,
  type MatchResults,
  type MatchView,
  type RoomEvent,
  roomEventTypes,
  type RoomView,
} from '@auction/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

const { bids, catalogueItems, ledgerEntries, matches, matchItems, ownerships, users, wallets } =
  schema;

let t: TestApp;
let service: ReturnType<typeof createRoomService>;
beforeAll(async () => {
  t = await createTestApp();
  await seedCatalogue(t.database);
  // The same rules on the same database, with the time passed in by the test. Matches here use the
  // longest timer, so the app's own clock never gets there first.
  service = createRoomService(t.database, () => {});
});
afterAll(() => t?.close());

const LONG = 300;
type Client = Awaited<ReturnType<typeof newPlayer>>;
async function newPlayer() {
  const { client } = await t.signUp();
  const { id } = (await client.send('GET', '/api/me')).body;
  return { ...client, client, id: id as string };
}

/** A running match between new players, all of them connected. */
async function startMatch(playerCount = 2, config: object = {}) {
  const players = await Promise.all(Array.from({ length: playerCount }, newPlayer));
  const [host, ...others] = players as [Client, ...Client[]];
  const room = await service.create(host.id, {
    name: 'Test match',
    visibility: 'PRIVATE',
    config: auctionConfigSchema.parse({ timerSeconds: LONG, itemCount: 2, ...config }),
  });
  for (const { id } of others) {
    await service.joinByCode(room.joinCode as string, id);
    await service.setReady(room.id, id, true);
  }
  for (const { id } of players) await service.syncPresence(room.id, id, () => true);
  const started = await service.start(room.id, host.id);
  return { roomId: room.id, host, others, players, started, match: matchOf(started) };
}
function matchOf(room: RoomView): MatchView {
  if (!room.match) throw new Error('No match');
  return room.match;
}
const view = async (roomId: string, player: Client) =>
  matchOf(await service.view(roomId, player.id));

function bid(
  roomId: string,
  player: { id: string },
  item: { id: string },
  amount: number,
  more = {},
) {
  const { at = Date.now(), requestId = randomUUID() } = more as { at?: number; requestId?: string };
  const request = { roomId, matchItemId: item.id, amount, clientRequestId: requestId };
  return service.placeBid(player.id, request, at);
}
const code = (reply: BidReply) => (reply.ok ? 'OK' : reply.code);
/** Moves time to just after the open item's deadline, or the end of the break. */
const finishStep = async (roomId: string, match: MatchView) =>
  service.advance(roomId, Date.parse(match.dueAt as string) + 1);
async function playToEnd(roomId: string, player: Client) {
  for (;;) {
    const room = await service.view(roomId, player.id);
    if (room.status === 'COMPLETED') return room;
    await finishStep(roomId, matchOf(room));
  }
}

/** Rebuilds every wallet from the ledger and the bids, and compares. */
async function checkBooks(roomId: string) {
  const { db } = t.database;
  const signed = sql<number>`coalesce(sum(case when ${ledgerEntries.type} in ('MATCH_BUDGET_GRANT', 'BID_RESERVATION_RELEASE') then ${ledgerEntries.amount} else -${ledgerEntries.amount} end), 0)::float`;
  const rows = await db
    .select({ wallet: wallets, balance: signed })
    .from(wallets)
    .innerJoin(matches, eq(wallets.matchId, matches.id))
    .innerJoin(ledgerEntries, eq(ledgerEntries.walletId, wallets.id))
    .where(eq(matches.roomId, roomId))
    .groupBy(wallets.id);
  expect(rows.length).toBeGreaterThan(0);
  const items = await db
    .select({ item: matchItems })
    .from(matchItems)
    .innerJoin(matches, eq(matchItems.matchId, matches.id))
    .where(eq(matches.roomId, roomId));
  const owned = await db
    .select({ owned: ownerships })
    .from(ownerships)
    .innerJoin(matches, eq(ownerships.matchId, matches.id))
    .where(eq(matches.roomId, roomId));
  for (const { wallet, balance } of rows) {
    expect(balance).toBe(wallet.startingBudget - wallet.completedSpend - wallet.reservedAmount);
    const mine = owned.filter((o) => o.owned.userId === wallet.userId);
    expect(mine.reduce((sum, o) => sum + o.owned.purchasePrice, 0)).toBe(wallet.completedSpend);
  }
  let reserved = 0;
  for (const { item } of items) {
    const history = await db
      .select()
      .from(bids)
      .where(eq(bids.matchItemId, item.id))
      .orderBy(asc(bids.sequenceNumber));
    expect(history.map((b) => b.sequenceNumber)).toEqual(history.map((_, index) => index + 1));
    const amounts = history.map((b) => b.amount);
    expect(amounts).toEqual([...new Set(amounts)].sort((a, b) => a - b));
    if (item.status === 'IN_AUCTION') reserved += amounts.at(-1) ?? 0;
    if (item.status === 'SOLD') expect(item.soldPrice).toBe(amounts.at(-1));
    const sales = owned.filter((o) => o.owned.matchItemId === item.id);
    expect(sales).toHaveLength(item.status === 'SOLD' ? 1 : 0);
  }
  expect(rows.reduce((sum, r) => sum + r.wallet.reservedAmount, 0)).toBe(reserved);
}

describe('starting', () => {
  it('gives everyone the budget and opens the first item', async () => {
    const { roomId, started, match, players } = await startMatch(3, { startingBudget: 70_000 });
    expect(started.status).toBe('IN_PROGRESS');
    expect(match).toMatchObject({ itemCount: 2, item: { number: 1, status: 'IN_AUCTION' } });
    expect(match.players.map((p) => p.userId)).toEqual(players.map((p) => p.id));
    expect(match.players.every((p) => p.available === 70_000)).toBe(true);
    expect(Date.parse(match.dueAt as string) - Date.now()).toBeGreaterThan((LONG - 5) * 1000);
    await checkBooks(roomId);
  });

  it('waits for the host and for everyone to be ready, and starts once', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await service.create(host.id, {
      name: 'Test match',
      visibility: 'PRIVATE',
      config: auctionConfigSchema.parse({ timerSeconds: LONG }),
    });
    await service.joinByCode(room.joinCode as string, friend.id);
    for (const { id } of [host, friend]) await service.syncPresence(room.id, id, () => true);
    await expect(service.start(room.id, host.id)).rejects.toMatchObject({ code: 'NOT_READY' });
    await service.setReady(room.id, friend.id, true);
    await expect(service.start(room.id, friend.id)).rejects.toMatchObject({ code: 'HOST_ONLY' });
    const results = await Promise.allSettled([1, 2, 3].map(() => service.start(room.id, host.id)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('only offers items that the budget can buy, and counts them for the settings', async () => {
    const [cheapest] = await t.database.db
      .select({ price: catalogueItems.startingPrice })
      .from(catalogueItems)
      .orderBy(asc(catalogueItems.startingPrice))
      .limit(1);
    const startingBudget = cheapest?.price as number;
    await expect(startMatch(2, { startingBudget, itemCount: 12 })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    const { match } = await startMatch(2, { startingBudget, itemCount: 1 });
    expect(match.item.startingPrice).toBeLessThanOrEqual(startingBudget);
  });

  it('keeps its own copy of each item', async () => {
    const { roomId, host, match } = await startMatch();
    const { slug, name } = match.item.snapshot;
    await t.database.db
      .update(catalogueItems)
      .set({ name: 'Renamed', startingPrice: 1 })
      .where(eq(catalogueItems.slug, slug));
    const after = (await view(roomId, host)).item;
    expect([after.snapshot.name, after.startingPrice]).toEqual([name, match.item.startingPrice]);
    await t.database.db.update(catalogueItems).set({ name }).where(eq(catalogueItems.slug, slug));
  });
});

describe('bidding', () => {
  it('moves the reservation from the old leader to the new one', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    const { item } = match;
    const [first, second] = [item.startingPrice, item.startingPrice + 100];
    expect(code(await bid(roomId, host, item, first))).toBe('OK');
    expect(code(await bid(roomId, friend, item, second))).toBe('OK');
    const now = await view(roomId, host);
    expect(now.item.bids.map((b) => [b.userId, b.amount])).toEqual([
      [friend.id, second],
      [host.id, first],
    ]);
    expect(now.item.minimumNextBid).toBe(second + 100);
    expect(now.players.map((p) => p.reserved)).toEqual([0, second]);
    await checkBooks(roomId);
  });

  it('explains each refusal and records none of them', async () => {
    const { roomId, host, others, match } = await startMatch(2, { startingBudget: 70_000 });
    const [friend] = others as [Client];
    const outsider = await newPlayer();
    const { item } = match;
    const price = item.startingPrice;
    const deadline = Date.parse(match.dueAt as string);
    const attempts = [
      [bid(roomId, outsider, item, price), 'NOT_IN_ROOM'],
      [bid(randomUUID(), host, item, price), 'NOT_IN_ROOM'],
      [bid(roomId, host, { id: randomUUID() }, price), 'ITEM_NOT_ACTIVE'],
      [bid(roomId, host, item, price - 1), 'BID_TOO_LOW'],
      [bid(roomId, host, item, 70_001), 'INSUFFICIENT_BUDGET'],
      [bid(roomId, host, item, price, { at: deadline }), 'BID_AFTER_DEADLINE'],
    ] as const;
    for (const [attempt, expected] of attempts) expect(code(await attempt)).toBe(expected);
    expect((await view(roomId, host)).item.bids).toHaveLength(0);
    await bid(roomId, host, item, price);
    expect(code(await bid(roomId, host, item, price + 100))).toBe('USER_NOT_ELIGIBLE');
    expect(code(await bid(roomId, friend, item, price + 1))).toBe('INVALID_INCREMENT');
    await service.setPaused(roomId, host.id, true);
    expect(code(await bid(roomId, friend, item, price + 100))).toBe('ROOM_NOT_IN_PROGRESS');
    expect((await view(roomId, host)).item.bids).toHaveLength(1);
    await checkBooks(roomId);
  });

  it('accepts one of many equal bids made at the same moment', async () => {
    const { roomId, players, match } = await startMatch(6);
    const replies = await Promise.all(
      players.map((p) => bid(roomId, p, match.item, match.item.startingPrice)),
    );
    expect(replies.filter((r) => r.ok)).toHaveLength(1);
    await checkBooks(roomId);
  });

  it('keeps a storm of different bids in one rising order', async () => {
    const { roomId, players, host, match } = await startMatch(5);
    const price = match.item.startingPrice;
    const replies = await Promise.all(
      Array.from({ length: 60 }, (_, n) =>
        bid(roomId, players[n % 5] as Client, match.item, price + ((n * 7) % 60) * 100),
      ),
    );
    const accepted = replies.filter((r) => r.ok).length;
    const { item, players: wallets } = await view(roomId, host);
    expect(item.bids[0]?.sequence).toBe(accepted);
    expect(wallets.filter((p) => p.reserved > 0)).toHaveLength(1);
    await checkBooks(roomId);
  });

  it('gives a repeated request its original answer', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    const { item } = match;
    const requestId = randomUUID();
    const send = (amount = item.startingPrice) => bid(roomId, host, item, amount, { requestId });
    const replies = await Promise.all([send(), send(), send()]);
    expect(replies[0]?.ok).toBe(true);
    expect(new Set(replies.map((r) => JSON.stringify(r))).size).toBe(1);
    await bid(roomId, friend, item, item.startingPrice + 100);
    await finishStep(roomId, await view(roomId, host));
    expect(await send()).toEqual(replies[0]);
    expect(code(await send(item.startingPrice + 500))).toBe('DUPLICATE_REQUEST');
    // Request IDs belong to a person, so one player cannot use up another's.
    const other = await bid(roomId, friend, item, item.startingPrice, { requestId });
    expect(code(other)).toBe('ITEM_NOT_ACTIVE');
    await checkBooks(roomId);
  });

  it('adds time for late bids, up to the limit', async () => {
    const { roomId, host, others, match } = await startMatch(2, {
      antiSniping: { triggerWindowSeconds: 5, extensionSeconds: 10, maxTotalExtensionSeconds: 15 },
    });
    const [friend] = others as [Client];
    let deadline = Date.parse(match.dueAt as string);
    const price = match.item.startingPrice;
    for (const [index, added] of [10_000, 5_000, 0].entries()) {
      const player = index % 2 ? friend : host;
      const at = deadline - 1_000;
      expect(code(await bid(roomId, player, match.item, price + index * 100, { at }))).toBe('OK');
      const next = Date.parse((await view(roomId, host)).dueAt as string);
      expect(next - deadline).toBe(added);
      deadline = next;
    }
    expect(code(await bid(roomId, friend, match.item, price + 900, { at: deadline }))).toBe(
      'BID_AFTER_DEADLINE',
    );
  });
});

describe('settlement', () => {
  it('sells each item once, however many times it is closed', async () => {
    const { roomId, host, match } = await startMatch();
    await bid(roomId, host, match.item, match.item.startingPrice);
    const after = Date.parse(match.dueAt as string) + 1;
    await Promise.all(Array.from({ length: 8 }, () => service.advance(roomId, after)));
    const now = await view(roomId, host);
    expect(now.item).toMatchObject({ number: 1, status: 'SOLD' });
    expect(now.players[0]).toMatchObject({
      spent: match.item.startingPrice,
      reserved: 0,
      itemsWon: 1,
    });
    await checkBooks(roomId);
  });

  it('either counts a bid or refuses it when the item closes at the same moment', async () => {
    const { roomId, players, host, match } = await startMatch(4, {
      antiSniping: { enabled: false },
    });
    const deadline = Date.parse(match.dueAt as string);
    const price = match.item.startingPrice;
    const [replies] = await Promise.all([
      Promise.all(
        players.map((p, n) => bid(roomId, p, match.item, price + n * 100, { at: deadline - 1 })),
      ),
      service.advance(roomId, deadline),
    ]);
    const best = Math.max(0, ...replies.map((r) => (r.ok ? r.amount : 0)));
    const { item, players: after } = await view(roomId, host);
    expect(item.status).toBe(best ? 'SOLD' : 'UNSOLD');
    expect(after.reduce((sum, p) => sum + p.spent, 0)).toBe(best);
    await checkBooks(roomId);
  });

  it('plays every item, finishes, and shows the results to the players only', async () => {
    const { roomId, host, others, match } = await startMatch(2, { itemCount: 3 });
    const [friend] = others as [Client];
    await bid(roomId, friend, match.item, match.item.startingPrice);
    const closed = matchOf(await finishStep(roomId, match));
    expect(closed.item.status).toBe('SOLD');
    // The next item waits for the break between items.
    const due = Date.parse(closed.dueAt as string);
    expect(matchOf(await service.advance(roomId, due - 1)).item.number).toBe(1);
    expect(matchOf(await service.advance(roomId, due)).item.number).toBe(2);
    const url = `/api/matches/${match.id}/results`;
    expect((await host.send('GET', url)).status).toBe(404);

    const final = await playToEnd(roomId, host);
    expect(final).toMatchObject({ status: 'COMPLETED', joinCode: null });
    expect(await service.current(host.id)).toBeNull();
    const results = (await host.send('GET', url)).body as MatchResults;
    const mine = results.players.find((p) => p.userId === friend.id);
    expect(mine?.purchases).toMatchObject([{ number: 1, price: match.item.startingPrice }]);
    expect(mine?.available).toBe(100_000 - match.item.startingPrice);
    expect(results.unsold.map((i) => i.number)).toEqual([2, 3]);
    expect(results.notOffered).toEqual([]);
    const outsider = await newPlayer();
    expect((await outsider.send('GET', url)).status).toBe(404);
    expect((await outsider.send('GET', `/api/rooms/${roomId}`)).status).toBe(404);
    await checkBooks(roomId);
  });

  it('keeps values secret until the end, then ranks the players by them', async () => {
    const { roomId, host, others, match } = await startMatch(2, { itemCount: 2 });
    const [friend] = others as [Client];
    const { db } = t.database;
    // Numbers that cannot turn up anywhere else by chance.
    const secrets = [8_765_431, 8_765_433];
    for (const [index, hiddenValue] of secrets.entries()) {
      await db
        .update(matchItems)
        .set({ hiddenValue, valueLow: 5, valueHigh: 9_000_000 })
        .where(and(eq(matchItems.matchId, match.id), eq(matchItems.sequenceNumber, index + 1)));
    }
    await db.update(users).set({ role: 'ADMIN' }).where(eq(users.id, host.id));
    const seen: unknown[] = [];
    const look = async () => {
      for (const player of [host, friend]) {
        seen.push(await service.view(roomId, player.id));
        for (const url of [
          `/api/rooms/${roomId}`,
          '/api/rooms/current',
          `/api/matches/${match.id}/results`,
          `/api/matches/${match.id}/bids`,
          '/api/me/ledger',
          '/api/me/matches',
          `/api/admin/rooms/${roomId}`,
        ]) {
          seen.push((await player.send('GET', url)).body);
        }
      }
    };
    await look();
    const price = match.item.startingPrice;
    await bid(roomId, friend, match.item, price);
    await look();
    const sold = matchOf(await finishStep(roomId, match));
    expect(sold.item).toMatchObject({ status: 'SOLD', valueHint: { low: 5, high: 9_000_000 } });
    await look();
    const events = await db.select().from(schema.roomEvents);
    const text = JSON.stringify([seen, events]);
    for (const secret of secrets) expect(text).not.toContain(String(secret));

    await playToEnd(roomId, host);
    const { body } = await host.send('GET', `/api/matches/${match.id}/results`);
    const results = body as MatchResults;
    expect(results.players.map((p) => p.userId)).toEqual([friend.id, host.id]);
    expect(results.players[0]?.purchases).toMatchObject([{ price, value: secrets[0] }]);
    expect(results.players.map((p) => p.outcome)).toEqual([
      {
        place: 1,
        itemValue: 8_765_431,
        total: 100_000 - price + 8_765_431,
        profit: 8_765_431 - price,
      },
      { place: 2, itemValue: 0, total: 100_000, profit: 0 },
    ]);
    expect(results.unsold).toMatchObject([{ value: secrets[1] }]);
  });

  it('draws new values for every match and still shows matches that had none', async () => {
    const { roomId, host, match } = await startMatch(2, { itemCount: 20 });
    const { db } = t.database;
    const rows = await db.select().from(matchItems).where(eq(matchItems.matchId, match.id));
    const ratios = rows.map((row) => (row.hiddenValue as number) / row.startingPrice);
    expect(new Set(ratios).size).toBeGreaterThan(5);
    await db
      .update(matchItems)
      .set({ hiddenValue: null, valueLow: null, valueHigh: null })
      .where(eq(matchItems.matchId, match.id));
    expect((await view(roomId, host)).item.valueHint).toBeNull();
    await service.end(roomId, host.id);
    await playToEnd(roomId, host);
    const { body } = await host.send('GET', `/api/matches/${match.id}/results`);
    expect((body as MatchResults).players.map((p) => p.outcome)).toEqual([null, null]);
  });

  it('refuses to rewrite bids or the ledger', async () => {
    const { roomId, host, match } = await startMatch();
    await bid(roomId, host, match.item, match.item.startingPrice);
    const { db } = t.database;
    await expect(db.update(bids).set({ amount: 1 })).rejects.toThrow();
    await expect(db.delete(bids)).rejects.toThrow();
    await expect(db.update(ledgerEntries).set({ amount: 1 })).rejects.toThrow();
    await expect(db.delete(ledgerEntries)).rejects.toThrow();
    await checkBooks(roomId);
  });
});

describe('host controls', () => {
  it('pauses and resumes with the time that was left', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    await expect(service.setPaused(roomId, friend.id, true)).rejects.toMatchObject({
      code: 'HOST_ONLY',
    });
    const paused = matchOf(await service.setPaused(roomId, host.id, true));
    expect(paused.dueAt).toBeNull();
    expect(paused.pausedRemainingMs).toBeGreaterThan((LONG - 5) * 1000);
    // Nothing closes while paused.
    await service.advance(roomId, Date.now() + 9_999_999);
    expect((await view(roomId, host)).item.status).toBe('IN_AUCTION');
    const before = Date.now();
    const resumed = matchOf(await service.setPaused(roomId, host.id, false));
    const left = Date.parse(resumed.dueAt as string) - before;
    expect(Math.abs(left - (paused.pausedRemainingMs as number))).toBeLessThan(500);
    expect(resumed.item.id).toBe(match.item.id);
  });

  it('pauses between items too', async () => {
    const { roomId, host, match } = await startMatch();
    await service.skip(roomId, host.id, match.item.id);
    await service.setPaused(roomId, host.id, true);
    const before = Date.now();
    const resumed = matchOf(await service.setPaused(roomId, host.id, false));
    const due = Date.parse(resumed.dueAt as string);
    expect(due - before).toBeGreaterThanOrEqual(MIN_RESUME_MS);
    expect(matchOf(await service.advance(roomId, due)).item.number).toBe(2);
  });

  it('skips an item nobody has bid on, and only that item', async () => {
    const { roomId, host, others, match } = await startMatch(2, { itemCount: 3 });
    const skipped = matchOf(await service.skip(roomId, host.id, match.item.id));
    expect(skipped.item.status).toBe('UNSOLD');
    const second = matchOf(await finishStep(roomId, skipped));
    // A second click on the first item arrives late.
    const again = matchOf(await service.skip(roomId, host.id, match.item.id));
    expect(again.item).toMatchObject({ number: 2, status: 'IN_AUCTION' });
    await bid(roomId, others[0] as Client, second.item, second.item.startingPrice);
    await expect(service.skip(roomId, host.id, second.item.id)).rejects.toMatchObject({
      code: 'ITEM_HAS_BIDS',
    });
  });

  it('ends after the open item, and lists what was not offered', async () => {
    const { roomId, host, match } = await startMatch(2, { itemCount: 3 });
    await bid(roomId, host, match.item, match.item.startingPrice);
    const ending = await service.end(roomId, host.id);
    expect(ending).toMatchObject({ status: 'IN_PROGRESS', match: { ending: true } });
    const closed = matchOf(await finishStep(roomId, match));
    expect(closed.item.status).toBe('SOLD');
    expect((await finishStep(roomId, closed)).status).toBe('COMPLETED');
    const results = await service.results(match.id, host.id);
    expect(results.notOffered.map((i) => i.number)).toEqual([2, 3]);
    // Listed by rank, and a buyer can make a loss.
    const buyer = results.players.find((p) => p.userId === host.id);
    expect(buyer?.purchases).toHaveLength(1);
  });
});

describe('absence', () => {
  it('keeps the bid of someone who leaves, and hands over the host role', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    await bid(roomId, host, match.item, match.item.startingPrice);
    const left = await service.leave(roomId, host.id);
    expect(left.hostUserId).toBe(friend.id);
    expect(code(await bid(roomId, host, match.item, 99_000))).toBe('NOT_IN_ROOM');
    const closed = matchOf(await finishStep(roomId, match));
    expect(closed.players[0]).toMatchObject({ userId: host.id, left: true, itemsWon: 1 });
    // The one who left may start something new, and can still see how it ended.
    expect(await service.current(host.id)).toBeNull();
    await playToEnd(roomId, friend);
    const { players } = await service.results(match.id, host.id);
    expect(players.find((p) => p.userId === host.id)?.purchases).toHaveLength(1);
    await checkBooks(roomId);
  });

  it('releases the open bid when the last person leaves', async () => {
    const { roomId, host, others, match } = await startMatch();
    await bid(roomId, host, match.item, match.item.startingPrice);
    await service.leave(roomId, host.id);
    const room = await service.leave(roomId, (others[0] as Client).id);
    expect(room.status).toBe('COMPLETED');
    expect(matchOf(room).players.every((p) => p.available === 100_000)).toBe(true);
    await checkBooks(roomId);
  });

  it('replaces an absent host but keeps every seat, until everyone is gone', async () => {
    const { roomId, host, others } = await startMatch();
    const [friend] = others as [Client];
    const tidy = (ms: number) => service.tidyRooms(new Date(Date.now() + ms));
    await service.setPaused(roomId, host.id, true);
    await service.syncPresence(roomId, host.id, () => false);
    await tidy(GRACE.seatMs + 5_000);
    const room = await service.view(roomId, friend.id);
    expect(room.hostUserId).toBe(friend.id);
    expect(room.participants).toHaveLength(2);
    await service.syncPresence(roomId, friend.id, () => false);
    await tidy(GRACE.emptyRoomMs + 5_000);
    expect((await service.view(roomId, friend.id)).status).toBe('COMPLETED');
  });
});

describe('after an outage', () => {
  it('gives an open item time for players to come back', async () => {
    const { roomId, host, match } = await startMatch();
    const deadline = Date.parse(match.dueAt as string);
    const plenty = matchOf(await service.recover(roomId, deadline - 60_000));
    expect(Date.parse(plenty.dueAt as string)).toBe(deadline);
    const late = matchOf(await service.recover(roomId, deadline + 60_000));
    expect(Date.parse(late.dueAt as string)).toBe(deadline + 60_000 + RECOVERY_MS);
    expect((await view(roomId, host)).item.status).toBe('IN_AUCTION');
  });

  it('reopens instead of closing when the timer was missed', async () => {
    const { roomId, match } = await startMatch();
    const now = Date.parse(match.dueAt as string) + OUTAGE_MS + 1;
    const reopened = matchOf(await service.advance(roomId, now));
    expect(reopened.item.status).toBe('IN_AUCTION');
    expect(Date.parse(reopened.dueAt as string)).toBe(now + RECOVERY_MS);
  });
});

describe('history', () => {
  const get = async (player: Client, url: string) => player.send('GET', `/api${url}`);

  it('lists finished matches, bids and credits, and shows no one the credits of another', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    const price = match.item.startingPrice;
    await bid(roomId, host, match.item, price);
    await bid(roomId, friend, match.item, price + 100);
    expect((await get(host, '/me/matches')).body.rows).toEqual([]);
    expect((await get(host, `/matches/${match.id}/bids`)).status).toBe(404);
    await playToEnd(roomId, host);

    const mine = (await get(friend, '/me/matches')).body as MatchHistory;
    expect(mine).toMatchObject({ page: 1, pageCount: 1, total: 1 });
    expect(mine.rows).toMatchObject([
      { matchId: match.id, itemCount: 2, itemsWon: 1, spent: price + 100, left: false },
    ]);
    expect(mine.rows[0]?.players).toHaveLength(2);
    const log = (await get(host, `/matches/${match.id}/bids`)).body as BidHistory;
    expect(log.rows.map((b) => [b.itemName, b.userId, b.amount])).toEqual([
      [match.item.snapshot.name, host.id, price],
      [match.item.snapshot.name, friend.id, price + 100],
    ]);

    const ledger = async (player: Client, query = '') =>
      ((await get(player, `/me/ledger${query}`)).body as Ledger).rows
        .map((row) => [row.type, row.change])
        .toReversed();
    expect(await ledger(host, `?matchId=${match.id}`)).toEqual([
      ['MATCH_BUDGET_GRANT', 100_000],
      ['BID_RESERVATION', -price],
      ['BID_RESERVATION_RELEASE', price],
    ]);
    expect(await ledger(friend)).toEqual([
      ['MATCH_BUDGET_GRANT', 100_000],
      ['BID_RESERVATION', -(price + 100)],
      ['BID_RESERVATION_RELEASE', price + 100],
      ['ITEM_PURCHASE', -(price + 100)],
    ]);

    const outsider = await newPlayer();
    expect((await get(outsider, '/me/matches')).body.total).toBe(0);
    expect((await get(outsider, `/me/ledger?matchId=${match.id}`)).body.total).toBe(0);
    for (const path of ['results', 'bids', 'rematch']) {
      expect((await get(outsider, `/matches/${match.id}/${path}`)).status).toBe(404);
    }
    const visitor = t.createClient();
    for (const path of ['matches', 'ledger']) {
      expect((await visitor.send('GET', `/api/me/${path}`)).status).toBe(401);
    }
  });

  it('splits long lists into pages without gaps or repeats', async () => {
    const { roomId, host, others, match } = await startMatch();
    const pair = [host, others[0] as Client];
    for (let n = 0; n < 30; n++) {
      const reply = await bid(
        roomId,
        pair[n % 2] as Client,
        match.item,
        match.item.startingPrice + n * 100,
      );
      expect(reply.ok).toBe(true);
    }
    await playToEnd(roomId, host);
    const pages = await Promise.all(
      [1, 2, 3].map(async (n) => (await get(host, `/matches/${match.id}/bids?page=${n}`)).body),
    );
    expect(pages.map((p) => p.rows.length)).toEqual([25, 5, 0]);
    expect(pages[0]).toMatchObject({ pageCount: 2, total: 30 });
    const amounts = pages.flatMap((p) => p.rows.map((b: { amount: number }) => b.amount));
    expect(amounts).toEqual(amounts.map((_, n) => match.item.startingPrice + n * 100));
    const ledger = await Promise.all(
      [1, 2].map(async (n) => (await get(host, `/me/ledger?page=${n}`)).body as Ledger),
    );
    expect(new Set(ledger.flatMap((p) => p.rows.map((r) => r.id))).size).toBe(ledger[0]?.total);
    expect((await get(host, '/me/ledger?page=0')).status).toBe(400);
  });
});

describe('rematch', () => {
  const ask = (player: Client, matchId: string) =>
    player.send('POST', `/api/matches/${matchId}/rematch`);

  it('brings everyone who asks into one new room with the same settings', async () => {
    const { roomId, host, players, match } = await startMatch(4, { startingBudget: 80_000 });
    expect((await ask(host, match.id)).status).toBe(404);
    const old = await playToEnd(roomId, host);
    const replies = await Promise.all(players.map((p) => ask(p, match.id)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const [id, ...rest] = new Set(replies.map((r) => r.body.id as string));
    expect(rest).toEqual([]);
    expect(id).not.toBe(roomId);
    const room = await service.view(id as string, host.id);
    expect(room).toMatchObject({
      status: 'WAITING',
      name: old.name,
      config: old.config,
      match: null,
    });
    expect(room.participants).toHaveLength(4);
    expect(room.participants.every((p) => !p.ready)).toBe(true);
    // Asking again changes nothing, and the finished match is untouched.
    expect((await ask(host, match.id)).body.sequence).toBe(room.sequence);
    expect(await service.view(roomId, host.id)).toEqual(old);
  });

  it('is only for the players, one room at a time, and can be opened again', async () => {
    const { roomId, host, others, match } = await startMatch();
    const [friend] = others as [Client];
    await playToEnd(roomId, host);
    expect((await ask(await newPlayer(), match.id)).status).toBe(404);
    const preview = async () =>
      (await friend.send('GET', `/api/matches/${match.id}/rematch`)).body.rematch;
    expect(await preview()).toBeNull();
    const first = (await ask(host, match.id)).body as RoomView;
    expect(await preview()).toMatchObject({ id: first.id, participantCount: 1, closedTo: null });
    const elsewhere = await friend.send('POST', '/api/rooms', {
      name: 'Another room',
      visibility: 'PRIVATE',
      config: auctionConfigSchema.parse({}),
    });
    expect((await ask(friend, match.id)).body.error.code).toBe('ALREADY_IN_ROOM');
    await service.leave(elsewhere.body.id, friend.id);
    await service.close(first.id, host.id);
    expect(await preview()).toBeNull();
    const second = (await ask(friend, match.id)).body as RoomView;
    expect(second.id).not.toBe(first.id);
    expect(second.hostUserId).toBe(friend.id);
  });
});

it('runs a whole match by itself over live connections', async () => {
  const players = [await newPlayer(), await newPlayer()];
  const [host, friend] = players as [Client, Client];
  const { body: room } = await host.send('POST', '/api/rooms', {
    name: 'Live match',
    visibility: 'PRIVATE',
    config: auctionConfigSchema.parse({
      timerSeconds: 5,
      itemCount: 1,
      antiSniping: { triggerWindowSeconds: 5, extensionSeconds: 1, maxTotalExtensionSeconds: 1 },
    }),
  });
  await friend.send('POST', '/api/rooms/join', { code: room.joinCode });
  await friend.send('POST', `/api/rooms/${room.id}/ready`, { ready: true });
  const events: { type: string; event: RoomEvent }[] = [];
  const sockets = await Promise.all(players.map((p) => t.openSocket(p.client)));
  const [hostSocket, friendSocket] = sockets as [(typeof sockets)[0], (typeof sockets)[0]];
  for (const type of roomEventTypes) {
    friendSocket.on(type, (event: RoomEvent) => events.push({ type, event }));
  }
  for (const socket of sockets) await socket.emitWithAck('join_room', { roomId: room.id });
  expect(Math.abs((await hostSocket.emitWithAck('server_time')) - Date.now())).toBeLessThan(500);

  const started = await host.send('POST', `/api/rooms/${room.id}/start`);
  const { item } = matchOf(started.body);
  const request = {
    roomId: room.id,
    matchItemId: item.id,
    amount: item.startingPrice,
    clientRequestId: randomUUID(),
  };
  // Claims about who is bidding are refused, not believed.
  const forged = await hostSocket.emitWithAck('place_bid', { ...request, userId: friend.id });
  expect(forged.ok).toBe(false);
  expect(await hostSocket.emitWithAck('place_bid', request)).toMatchObject({ ok: true });
  const flood = await Promise.all(
    Array.from({ length: 20 }, () =>
      friendSocket.emitWithAck('place_bid', { ...request, clientRequestId: randomUUID() }),
    ),
  );
  expect(flood.filter((r: BidReply) => code(r) === 'RATE_LIMITED')).toHaveLength(5);

  await vi.waitFor(() => expect(events.at(-1)?.type).toBe('auction_completed'), {
    timeout: 13_000,
    interval: 100,
  });
  const order = events
    .map((e) => e.type)
    .filter((type) => type !== 'participant_connection_changed');
  expect(order).toEqual([
    'auction_started',
    'item_opened',
    'bid_accepted',
    'timer_extended',
    'item_sold',
    'auction_completed',
  ]);
  const [settled] = await t.database.db.select().from(matchItems).where(eq(matchItems.id, item.id));
  const open = Number(settled?.closedAt) - Number(settled?.openedAt);
  // Five seconds, plus one for the late bid. Never early, and closed promptly.
  expect(open).toBeGreaterThanOrEqual(6_000);
  expect(open).toBeLessThan(6_800);
  const sold = events.find((e) => e.type === 'item_sold')?.event.room.match;
  expect(Date.parse(sold?.dueAt as string) - Number(settled?.closedAt)).toBe(INTERMISSION_MS);
  await checkBooks(room.id);
});

it('stops a suspended player from bidding', async () => {
  const { roomId, host, match } = await startMatch();
  await t.database.db.update(users).set({ status: 'SUSPENDED' }).where(eq(users.id, host.id));
  expect(code(await bid(roomId, host, match.item, match.item.startingPrice))).toBe(
    'USER_NOT_ELIGIBLE',
  );
});
