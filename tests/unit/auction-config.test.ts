import { auctionConfigSchema } from '@auction/shared';
import { describe, expect, it } from 'vitest';

describe('auctionConfigSchema', () => {
  it("fills in the specification's defaults", () => {
    expect(auctionConfigSchema.parse({})).toEqual({
      mode: 'CLASSIC_ASCENDING',
      minParticipants: 2,
      maxParticipants: 10,
      startingBudget: 100_000,
      defaultBidIncrement: 100,
      timerSeconds: 20,
      antiSniping: {
        enabled: true,
        triggerWindowSeconds: 5,
        extensionSeconds: 10,
        maxTotalExtensionSeconds: 60,
      },
      minimumStartingPrice: 100,
      categorySlug: null,
      itemCount: 10,
      allowSpectators: true,
      allowChat: true,
    });
  });

  it.each([
    ['a fractional budget', { startingBudget: 100.5 }],
    ['a negative budget', { startingBudget: -1 }],
    ['a budget sent as text', { startingBudget: '100000' }],
    ['a zero increment', { defaultBidIncrement: 0 }],
    ['one player', { minParticipants: 1 }],
    ['eleven players', { maxParticipants: 11 }],
    ['a minimum above the maximum', { minParticipants: 5, maxParticipants: 3 }],
    ['an increment above the budget', { startingBudget: 100, defaultBidIncrement: 200 }],
    [
      'a late-bid window longer than the timer',
      { timerSeconds: 5, antiSniping: { triggerWindowSeconds: 6 } },
    ],
    ['an unknown setting', { hostBalance: 5 }],
  ])('rejects %s', (_name, input) => {
    expect(auctionConfigSchema.safeParse(input).success).toBe(false);
  });
});
