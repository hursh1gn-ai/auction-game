import {
  availableCredits,
  deadlineAfterPause,
  deadlineAfterRestart,
  drawHiddenValue,
  judgeBid,
  judgeDeadline,
  minimumNextBid,
  rankPlayers,
  type OpenItem,
  type Rules,
  type Wallet,
} from '@auction/core';
import { describe, expect, it } from 'vitest';

const rules: Rules = {
  timerMs: 20_000,
  increment: 100,
  antiSniping: { enabled: true, windowMs: 5_000, extensionMs: 10_000, maxTotalMs: 25_000 },
};
const DEADLINE = 1_000_000;
const item: OpenItem = { startingPrice: 500, leader: null, deadlineAt: DEADLINE, extendedMs: 0 };
const led: OpenItem = { ...item, leader: { userId: 'ann', amount: 1_000 } };
const wallet: Wallet = { startingBudget: 5_000, spent: 0, reserved: 0 };
const bid = (change: Partial<Parameters<typeof judgeBid>[0]> = {}) =>
  judgeBid({
    item,
    rules,
    wallet,
    userId: 'bob',
    amount: 500,
    receivedAt: DEADLINE - 15_000,
    ...change,
  });

describe('amounts', () => {
  it('accepts a first bid at the starting price and refuses one below it', () => {
    expect(bid().accepted).toBe(true);
    expect(bid({ amount: 499 })).toEqual({ accepted: false, code: 'BID_TOO_LOW' });
  });

  it.each([
    [900, 'BID_TOO_LOW'],
    [1_000, 'BID_TOO_LOW'],
    [1_099, 'INVALID_INCREMENT'],
  ])('refuses %i when the leader has 1,000', (amount, code) => {
    expect(bid({ item: led, amount })).toEqual({ accepted: false, code });
  });

  it('accepts exactly the next bid, and any higher one', () => {
    expect(minimumNextBid(led, rules)).toBe(1_100);
    expect(bid({ item: led, amount: 1_100 }).accepted).toBe(true);
    expect(bid({ item: led, amount: 1_237 }).accepted).toBe(true);
  });

  it.each([Number.NaN, Infinity, 1_100.5, -1, 2 ** 53])('refuses %d', (amount) => {
    expect(bid({ item: led, amount }).accepted).toBe(false);
  });

  it('refuses the current leader', () => {
    expect(bid({ item: led, userId: 'ann', amount: 2_000 })).toMatchObject({
      code: 'USER_NOT_ELIGIBLE',
    });
  });

  it('counts purchases and reservations against the budget, and allows spending all of it', () => {
    const used = { startingBudget: 5_000, spent: 3_000, reserved: 500 };
    expect(availableCredits(used)).toBe(1_500);
    expect(bid({ wallet: used, amount: 1_500 }).accepted).toBe(true);
    expect(bid({ wallet: used, amount: 1_501 })).toMatchObject({ code: 'INSUFFICIENT_BUDGET' });
  });
});

describe('time', () => {
  it('accepts a bid until the deadline and refuses one at it', () => {
    expect(bid({ receivedAt: DEADLINE - 1 }).accepted).toBe(true);
    expect(bid({ receivedAt: DEADLINE })).toMatchObject({ code: 'BID_AFTER_DEADLINE' });
  });

  it('adds time only for bids in the final window', () => {
    expect(bid({ receivedAt: DEADLINE - 5_001 })).toMatchObject({ deadlineAt: DEADLINE });
    expect(bid({ receivedAt: DEADLINE - 5_000 })).toMatchObject({
      addedMs: 10_000,
      deadlineAt: DEADLINE + 10_000,
    });
  });

  it('never adds more than the limit in total', () => {
    let current = item;
    const added: number[] = [];
    for (let n = 0; n < 4; n++) {
      const result = bid({ item: current, receivedAt: current.deadlineAt - 1 });
      if (!result.accepted) throw new Error('refused');
      added.push(result.addedMs);
      current = { ...current, deadlineAt: result.deadlineAt, extendedMs: result.extendedMs };
    }
    expect(added).toEqual([10_000, 10_000, 5_000, 0]);
    expect(current.deadlineAt).toBe(DEADLINE + 25_000);
  });

  it('adds nothing when the rule is off', () => {
    const off = { ...rules, antiSniping: { ...rules.antiSniping, enabled: false } };
    expect(bid({ rules: off, receivedAt: DEADLINE - 1 })).toMatchObject({ addedMs: 0 });
  });

  it('waits before the deadline, closes at it, and reopens after an outage', () => {
    expect(judgeDeadline(DEADLINE, DEADLINE - 1)).toEqual({ action: 'WAIT' });
    expect(judgeDeadline(DEADLINE, DEADLINE)).toEqual({ action: 'CLOSE' });
    expect(judgeDeadline(DEADLINE, DEADLINE + 60_000)).toEqual({
      action: 'REOPEN',
      deadlineAt: DEADLINE + 70_000,
    });
  });

  it('gives a fair amount of time after a restart or a pause', () => {
    expect(deadlineAfterRestart(DEADLINE, DEADLINE - 2_000)).toBe(DEADLINE + 8_000);
    expect(deadlineAfterRestart(DEADLINE, DEADLINE - 15_000)).toBe(DEADLINE);
    expect(deadlineAfterPause(12_000, 1_000)).toBe(13_000);
    expect(deadlineAfterPause(300, 1_000)).toBe(6_000);
  });
});

describe('secret values', () => {
  it.each([1, 7, 100, 450, 2_500, 9_500, 1_000_000_000])(
    'stay inside the hint for a starting price of %i, at any place in it',
    (startingPrice) => {
      const places = [];
      for (let n = 0; n < 2_000; n++) {
        const { value, low, high } = drawHiddenValue(startingPrice, Math.random);
        expect(low).toBeGreaterThan(0);
        // Never a hint that is lower than the value could be.
        expect(low).toBeGreaterThanOrEqual(startingPrice / 2);
        expect(low).toBeLessThan(high);
        expect(value).toBeGreaterThanOrEqual(low);
        expect(value).toBeLessThanOrEqual(high);
        expect(Number.isInteger(value)).toBe(true);
        places.push((value - low) / (high - low));
      }
      expect(Math.min(...places)).toBeLessThan(0.1);
      expect(Math.max(...places)).toBeGreaterThan(0.9);
    },
  );

  it('can make a company worth less or more than its starting price', () => {
    expect(drawHiddenValue(1_000, () => 0).value).toBe(500);
    expect(drawHiddenValue(1_000, () => 0.999_999).value).toBe(3_000);
  });

  it('rank players by credits left plus value, and let ties share a place', () => {
    const ranked = rankPlayers([
      { id: 'ann', creditsLeft: 100, itemValue: 0 },
      { id: 'bob', creditsLeft: 20, itemValue: 150 },
      { id: 'cat', creditsLeft: 60, itemValue: 40 },
      { id: 'dan', creditsLeft: 10, itemValue: 5 },
    ]);
    expect(ranked.map((p) => [p.id, p.total, p.place])).toEqual([
      ['bob', 170, 1],
      ['ann', 100, 2],
      ['cat', 100, 2],
      ['dan', 15, 4],
    ]);
  });
});
