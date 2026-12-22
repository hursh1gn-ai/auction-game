import type { Database } from '@auction/database';
import { sql } from 'drizzle-orm';

/** Each query returns the records that break one rule, so an empty answer is a good one. */
const rules = {
  'An item was sold to someone other than its highest bidder, or at another price': sql`
    select i.id from match_items i
    left join lateral (
      select user_id, amount from bids where match_item_id = i.id order by amount desc limit 1
    ) top on true
    left join ownerships o on o.match_item_id = i.id
    where i.status in ('SOLD', 'UNSOLD') and (
      (top.user_id is null) <> (i.status = 'UNSOLD')
      or o.user_id is distinct from top.user_id
      or o.purchase_price is distinct from top.amount
      or i.sold_price is distinct from top.amount
    )`,
  'An item was never decided': sql`
    select id from match_items where status not in ('SOLD', 'UNSOLD')`,
  'Bids on an item have a gap, or one does not raise the one before': sql`
    select id from (
      select id, sequence_number, amount,
        row_number() over w as expected, lag(amount) over w as previous
      from bids window w as (partition by match_item_id order by sequence_number)
    ) b where sequence_number <> expected or amount <= previous`,
  'A balance does not match its ledger': sql`
    select w.id from wallets w join ledger_entries l on l.wallet_id = w.id
    group by w.id having
      w.starting_budget <> sum(l.amount) filter (where l.type = 'MATCH_BUDGET_GRANT')
      or w.completed_spend <> coalesce(sum(l.amount) filter (where l.type = 'ITEM_PURCHASE'), 0)
      or w.reserved_amount <> coalesce(sum(l.amount) filter (where l.type = 'BID_RESERVATION'), 0)
        - coalesce(sum(l.amount) filter (where l.type = 'BID_RESERVATION_RELEASE'), 0)
      or w.sale_income <> coalesce(sum(l.amount) filter (where l.type = 'STAKE_SALE'), 0)`,
  'The market skipped a round for a stake that somebody bought': sql`
    select i.id from match_items i join matches m on m.id = i.match_id
    left join stake_prices p on p.match_item_id = i.id
    where i.status = 'SOLD' group by i.id, m.market_round
    having count(p.round) <> coalesce(m.market_round, 0)`,
  'A player spent more than their budget, or credits are still held after the match': sql`
    select id from wallets where completed_spend > starting_budget or reserved_amount <> 0`,
  "A player's purchases do not add up to what they spent": sql`
    select w.id from wallets w
    left join ownerships o on o.match_id = w.match_id and o.user_id = w.user_id
    group by w.id having w.completed_spend <> coalesce(sum(o.purchase_price), 0)`,
  'Room events have a gap': sql`
    select r.id from rooms r left join room_events e on e.room_id = r.id
    group by r.id having count(e.sequence) <> r.event_sequence
      or coalesce(max(e.sequence), 0) <> r.event_sequence`,
};

export async function findProblems(
  { db }: Database,
  accepted: { bidId: string; userId: string; amount: number }[],
) {
  const problems: string[] = [];
  for (const [rule, query] of Object.entries(rules)) {
    const { rows } = await db.execute(query);
    if (rows.length > 0) problems.push(`${rule} (${rows.length}).`);
  }
  // Every bid a player was told about must be saved exactly as they were told.
  const { rows } = await db.execute<{ id: string; user_id: string; amount: string | number }>(
    sql`select id, user_id, amount from bids`,
  );
  const saved = new Map(rows.map((row) => [row.id, row]));
  const lost = accepted.filter(({ bidId, userId, amount }) => {
    const bid = saved.get(bidId);
    return bid?.user_id !== userId || Number(bid.amount) !== amount;
  });
  if (lost.length > 0) problems.push(`An accepted bid was lost or changed (${lost.length}).`);
  return problems;
}
