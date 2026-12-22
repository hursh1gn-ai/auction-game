import { type Database, schema } from '@auction/database';
import type { BidHistory, Ledger, MatchHistory } from '@auction/shared';
import { and, asc, count, desc, eq, isNotNull, sql } from 'drizzle-orm';

const { bids, ledgerEntries, matches, matchItems, ownerships, roomMembers, rooms, users, wallets } =
  schema;
type Db = Database['db'];

const HISTORY_PAGE = 10;
const LOG_PAGE = 25;
const describePage = (page: number, size: number, total: number) => ({
  page,
  pageCount: Math.max(1, Math.ceil(total / size)),
  total,
});
const itemName = sql<string>`${matchItems.snapshot} ->> 'name'`;

export async function listMatches(db: Db, userId: string, page: number): Promise<MatchHistory> {
  const mine = and(eq(wallets.userId, userId), isNotNull(matches.completedAt));
  const [rows, totals] = await Promise.all([
    db
      .select({
        matchId: matches.id,
        roomName: rooms.name,
        completedAt: matches.completedAt,
        spent: wallets.completedSpend,
        leftAt: roomMembers.leftAt,
        itemCount: sql<number>`(select count(*)::int from ${matchItems} where ${matchItems.matchId} = ${matches.id})`,
        itemsWon: sql<number>`(select count(*)::int from ${ownerships} where ${ownerships.matchId} = ${matches.id} and ${ownerships.userId} = ${userId})`,
        players: sql<
          string[]
        >`array(select p.display_name from ${users} p join ${wallets} w on w.user_id = p.id where w.match_id = ${matches.id} order by p.display_name)`,
      })
      .from(wallets)
      .innerJoin(matches, eq(wallets.matchId, matches.id))
      .innerJoin(rooms, eq(matches.roomId, rooms.id))
      .innerJoin(
        roomMembers,
        and(eq(roomMembers.roomId, rooms.id), eq(roomMembers.userId, wallets.userId)),
      )
      .where(mine)
      .orderBy(desc(matches.completedAt), desc(matches.id))
      .limit(HISTORY_PAGE)
      .offset((page - 1) * HISTORY_PAGE),
    db
      .select({ total: count() })
      .from(wallets)
      .innerJoin(matches, eq(wallets.matchId, matches.id))
      .where(mine),
  ]);
  return {
    rows: rows.map(({ leftAt, completedAt, ...row }) => ({
      ...row,
      completedAt: (completedAt as Date).toISOString(),
      left: leftAt !== null,
    })),
    ...describePage(page, HISTORY_PAGE, totals[0]?.total ?? 0),
  };
}

/** The caller checks that the reader played in this match. */
export async function listBids(db: Db, matchId: string, page: number): Promise<BidHistory> {
  const ofMatch = eq(matchItems.matchId, matchId);
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: bids.id,
        itemNumber: matchItems.sequenceNumber,
        itemName,
        userId: bids.userId,
        displayName: users.displayName,
        amount: bids.amount,
        acceptedAt: bids.acceptedAt,
      })
      .from(bids)
      .innerJoin(matchItems, eq(bids.matchItemId, matchItems.id))
      .innerJoin(users, eq(bids.userId, users.id))
      .where(ofMatch)
      .orderBy(asc(matchItems.sequenceNumber), asc(bids.sequenceNumber))
      .limit(LOG_PAGE)
      .offset((page - 1) * LOG_PAGE),
    db
      .select({ total: count() })
      .from(bids)
      .innerJoin(matchItems, eq(bids.matchItemId, matchItems.id))
      .where(ofMatch),
  ]);
  return {
    rows: rows.map((row) => ({ ...row, acceptedAt: row.acceptedAt.toISOString() })),
    ...describePage(page, LOG_PAGE, totals[0]?.total ?? 0),
  };
}

const ADDS = new Set([
  'MATCH_BUDGET_GRANT',
  'BID_RESERVATION_RELEASE',
  'MATCH_REFUND',
  'STAKE_SALE',
]);

/** Only ever the reader's own entries: there is no way to ask for someone else's. */
export async function listLedger(
  db: Db,
  userId: string,
  { page, matchId }: { page: number; matchId?: string | undefined },
): Promise<Ledger> {
  const mine = and(eq(wallets.userId, userId), matchId ? eq(wallets.matchId, matchId) : undefined);
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: ledgerEntries.id,
        matchId: wallets.matchId,
        roomName: rooms.name,
        type: ledgerEntries.type,
        amount: ledgerEntries.amount,
        itemName: sql<string | null>`${itemName}`,
        createdAt: ledgerEntries.createdAt,
      })
      .from(ledgerEntries)
      .innerJoin(wallets, eq(ledgerEntries.walletId, wallets.id))
      .innerJoin(matches, eq(wallets.matchId, matches.id))
      .innerJoin(rooms, eq(matches.roomId, rooms.id))
      .leftJoin(matchItems, eq(ledgerEntries.matchItemId, matchItems.id))
      .where(mine)
      .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
      .limit(LOG_PAGE)
      .offset((page - 1) * LOG_PAGE),
    db
      .select({ total: count() })
      .from(ledgerEntries)
      .innerJoin(wallets, eq(ledgerEntries.walletId, wallets.id))
      .where(mine),
  ]);
  return {
    rows: rows.map(({ amount, createdAt, ...row }) => ({
      ...row,
      change: ADDS.has(row.type) ? amount : -amount,
      createdAt: createdAt.toISOString(),
    })),
    ...describePage(page, LOG_PAGE, totals[0]?.total ?? 0),
  };
}
