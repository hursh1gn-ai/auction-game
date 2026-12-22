/**
 * The rules of an ascending auction. Nothing here reads a clock, a database or the network:
 * the caller passes in the current state and time, and saves the result.
 * Times are milliseconds since 1970. Amounts are whole credits.
 */

export interface Rules {
  timerMs: number;
  increment: number;
  antiSniping: { enabled: boolean; windowMs: number; extensionMs: number; maxTotalMs: number };
}

export interface OpenItem {
  startingPrice: number;
  leader: { userId: string; amount: number } | null;
  deadlineAt: number;
  /** Time already added by late bids. */
  extendedMs: number;
}

export interface Wallet {
  startingBudget: number;
  spent: number;
  /** Set aside for the bid that is currently leading. */
  reserved: number;
}

export type BidRejection =
  | 'BID_AFTER_DEADLINE'
  | 'USER_NOT_ELIGIBLE'
  | 'BID_TOO_LOW'
  | 'INVALID_INCREMENT'
  | 'INSUFFICIENT_BUDGET';

export type BidJudgement =
  | { accepted: false; code: BidRejection }
  | { accepted: true; deadlineAt: number; extendedMs: number; addedMs: number };

/** Time between one item closing and the next opening, so players can see the result. */
export const INTERMISSION_MS = 4_000;
/** What an item gets when the server was away as its deadline passed. */
export const RECOVERY_MS = 10_000;
/** An item closed later than this means the server was away, and players could not bid. */
export const OUTAGE_MS = 3_000;
/** Nobody should lose an item because play resumed with an instant left. */
export const MIN_RESUME_MS = 5_000;

export const availableCredits = (wallet: Wallet) =>
  wallet.startingBudget - wallet.spent - wallet.reserved;

export const minimumNextBid = (item: Pick<OpenItem, 'startingPrice' | 'leader'>, rules: Rules) =>
  item.leader ? item.leader.amount + rules.increment : item.startingPrice;

export function judgeBid(bid: {
  item: OpenItem;
  rules: Rules;
  wallet: Wallet;
  userId: string;
  amount: number;
  receivedAt: number;
}): BidJudgement {
  const { item, rules, wallet, userId, amount, receivedAt } = bid;
  const reject = (code: BidRejection) => ({ accepted: false, code }) as const;

  if (receivedAt >= item.deadlineAt) return reject('BID_AFTER_DEADLINE');
  // The leader cannot outbid themselves, so their own reservation never needs to be counted back.
  if (item.leader?.userId === userId) return reject('USER_NOT_ELIGIBLE');
  if (!Number.isSafeInteger(amount) || amount < item.startingPrice) return reject('BID_TOO_LOW');
  if (item.leader && amount <= item.leader.amount) return reject('BID_TOO_LOW');
  if (amount < minimumNextBid(item, rules)) return reject('INVALID_INCREMENT');
  if (amount > availableCredits(wallet)) return reject('INSUFFICIENT_BUDGET');

  const { enabled, windowMs, extensionMs, maxTotalMs } = rules.antiSniping;
  const late = enabled && item.deadlineAt - receivedAt <= windowMs;
  const addedMs = late ? Math.min(extensionMs, Math.max(0, maxTotalMs - item.extendedMs)) : 0;
  return {
    accepted: true,
    addedMs,
    deadlineAt: item.deadlineAt + addedMs,
    extendedMs: item.extendedMs + addedMs,
  };
}

export type DueAction =
  { action: 'WAIT' } | { action: 'CLOSE' } | { action: 'REOPEN'; deadlineAt: number };

/** What to do with the open item when its timer fires. */
export function judgeDeadline(deadlineAt: number, now: number): DueAction {
  if (now < deadlineAt) return { action: 'WAIT' };
  if (now - deadlineAt > OUTAGE_MS) return { action: 'REOPEN', deadlineAt: now + RECOVERY_MS };
  return { action: 'CLOSE' };
}

/** After a restart players need time to reconnect, whether or not the deadline has passed. */
export const deadlineAfterRestart = (deadlineAt: number, now: number) =>
  Math.max(deadlineAt, now + RECOVERY_MS);

export const remainingAtPause = (dueAt: number, now: number) => Math.max(0, dueAt - now);
export const deadlineAfterPause = (remainingMs: number, now: number) =>
  now + Math.max(remainingMs, MIN_RESUME_MS);

export interface HiddenValue {
  value: number;
  /** What players are told before they bid. The value can be anywhere in between, ends included. */
  low: number;
  high: number;
}

/**
 * Draws what an item is secretly worth, between half and three times its starting price. The hint is
 * drawn first and the value then falls anywhere in it with the same chance, so knowing these rules
 * tells a player nothing more than the hint does.
 * `random` returns a number from 0 up to but not including 1, and must be unpredictable to players.
 */
export function drawHiddenValue(startingPrice: number, random: () => number): HiddenValue {
  const step = startingPrice >= 1_000 ? 100 : startingPrice >= 100 ? 10 : 1;
  const steps = startingPrice / step;
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  const lowest = Math.max(1, Math.ceil(steps * 0.5));
  const highest = Math.max(lowest + 2, Math.ceil(steps * 3));
  const width = Math.max(2, Math.round(steps * 1.5));
  const low = between(lowest, Math.max(lowest, highest - width));
  const high = low + width;
  return { value: between(low, high) * step, low: low * step, high: high * step };
}

/** Credits left plus what the bought items turned out to be worth decide the places. Ties share one. */
export function rankPlayers<T extends { creditsLeft: number; itemValue: number }>(players: T[]) {
  const totals = players.map((player) => ({
    ...player,
    total: player.creditsLeft + player.itemValue,
  }));
  return totals
    .map((player) => ({
      ...player,
      place: 1 + totals.filter((other) => other.total > player.total).length,
    }))
    .toSorted((a, b) => a.place - b.place);
}
