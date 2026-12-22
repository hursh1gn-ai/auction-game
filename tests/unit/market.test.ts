import { drawNews, drawStake, headlines, MARKET_ROUNDS, moveWorth } from '@auction/core';
import { describe, expect, it } from 'vitest';

/** The same numbers on every run, so that the averages below never fail by bad luck. */
function repeatable(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const usual = { size: 5_700, players: 3, itemCount: 10, budget: 100_000, minimumOpeningBid: 100 };

describe('stakes', () => {
  it.each([
    usual,
    { ...usual, size: 1 },
    { ...usual, size: 1_000_000_000 },
    { ...usual, players: 10, itemCount: 1 },
    { ...usual, players: 2, itemCount: 50 },
    { ...usual, budget: 1, minimumOpeningBid: 1 },
    { ...usual, budget: 1_000_000_000, minimumOpeningBid: 1_000_000_000 },
  ])('are whole and can be opened by everyone: %o', (match) => {
    const random = repeatable(1);
    for (let n = 0; n < 500; n++) {
      const { percent, worth, openingBid } = drawStake({ ...match, random });
      for (const amount of [percent, worth, openingBid])
        expect(Number.isSafeInteger(amount)).toBe(true);
      expect(percent).toBeGreaterThanOrEqual(1);
      expect(percent).toBeLessThanOrEqual(30);
      expect(worth).toBeGreaterThanOrEqual(1);
      expect(openingBid).toBeGreaterThanOrEqual(match.minimumOpeningBid);
      expect(openingBid).toBeLessThanOrEqual(match.budget);
    }
  });

  it('are a smaller part of a bigger company, for about the same credits', () => {
    const average = (size: number) => {
      const random = repeatable(2);
      const drawn = Array.from({ length: 2_000 }, () => drawStake({ ...usual, size, random }));
      const mean = (pick: 'percent' | 'worth') =>
        drawn.reduce((sum, stake) => sum + stake[pick], 0) / drawn.length;
      return { percent: mean('percent'), worth: mean('worth') };
    };
    const [giant, small] = [average(9_500), average(2_500)];
    expect(giant.percent).toBeLessThan(small.percent / 3);
    expect(Math.abs(giant.worth / small.worth - 1)).toBeLessThan(0.1);
  });

  it.each([2, 3, 5])('open well below what they are worth with %i players', (players) => {
    const random = repeatable(3);
    for (let n = 0; n < 500; n++) {
      const { worth, openingBid } = drawStake({ ...usual, players, random });
      expect(openingBid / worth).toBeLessThan(0.5);
      expect(worth).toBeLessThanOrEqual(usual.budget);
    }
  });
});

describe('prices', () => {
  const moves = (news: 'GOOD' | 'BAD' | null) => {
    const random = repeatable(4);
    return Array.from({ length: 5_000 }, () => moveWorth(10_000, news, random) / 10_000 - 1);
  };
  const share = (list: number[], test: (change: number) => boolean) =>
    list.filter(test).length / list.length;

  it('mostly follow the news, but not always', () => {
    expect(share(moves('GOOD'), (change) => change > 0)).toBeCloseTo(0.8, 1);
    expect(share(moves('BAD'), (change) => change < 0)).toBeCloseTo(0.8, 1);
    expect(share(moves(null), (change) => change > 0)).toBeCloseTo(0.5, 1);
  });

  it('move by at most 28% at a time, and never reach zero', () => {
    for (const change of [...moves('GOOD'), ...moves('BAD'), ...moves(null)]) {
      expect(Math.abs(change)).toBeLessThanOrEqual(0.28);
    }
    expect(moveWorth(1, 'BAD', () => 0)).toBe(1);
  });

  it('give someone who pays what a stake is worth about an even chance', () => {
    const random = repeatable(5);
    let profits = 0;
    const games = 4_000;
    for (let n = 0; n < games; n++) {
      let worth = 30_000;
      for (let round = 0; round < MARKET_ROUNDS; round++) {
        const news = random() < 0.35 ? (random() < 0.5 ? 'GOOD' : 'BAD') : null;
        worth = moveWorth(worth, news, random);
      }
      if (worth > 30_000) profits++;
    }
    expect(profits / games).toBeGreaterThan(0.45);
    expect(profits / games).toBeLessThan(0.55);
  });
});

describe('news', () => {
  const companies = (count: number) =>
    Array.from({ length: count }, (_, n) => ({ name: `Company ${n}` }));

  it.each([
    [1, 1],
    [6, 2],
    [50, 4],
  ])('is about some of %i companies, never twice about one', (count, expected) => {
    const news = drawNews(companies(count), repeatable(6));
    expect(news).toHaveLength(expected);
    expect(new Set(news.map((n) => n.company.name)).size).toBe(expected);
    expect(new Set(news.map((n) => n.headline)).size).toBe(expected);
    for (const { company, headline } of news) expect(headline).toContain(company.name);
  });

  it('always names the company, and copies names with special characters as they are', () => {
    for (const headline of [...headlines.GOOD, ...headlines.BAD]) {
      expect(headline.split('{company}')).toHaveLength(2);
    }
    const [news] = drawNews([{ name: "Say $& and $'" }], repeatable(7));
    expect(news?.headline).toContain("Say $& and $'");
  });
});
