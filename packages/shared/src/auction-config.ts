import { z } from 'zod';

const wholeNumber = (min: number, max: number) => {
  const message = `Enter a whole number from ${min.toLocaleString('en')} to ${max.toLocaleString('en')}.`;
  // Stops at the first problem, so rules that compare settings only see valid numbers.
  const error = { message, abort: true };
  return z.int(error).min(min, error).max(max, error);
};

/** Integer credits. Capped well below Number.MAX_SAFE_INTEGER so sums stay exact. */
export const creditsSchema = wholeNumber(1, 1_000_000_000);

const antiSnipingSchema = z.strictObject({
  enabled: z.boolean().default(true),
  triggerWindowSeconds: wholeNumber(1, 60).default(5),
  extensionSeconds: wholeNumber(1, 60).default(10),
  maxTotalExtensionSeconds: wholeNumber(0, 600).default(60),
});

/** Match settings from Appendix A of the specification, with the server's allowed ranges. */
export const auctionConfigSchema = z
  .strictObject({
    mode: z.literal('CLASSIC_ASCENDING').default('CLASSIC_ASCENDING'),
    minParticipants: wholeNumber(2, 10).default(2),
    maxParticipants: wholeNumber(2, 10).default(10),
    startingBudget: creditsSchema.default(100_000),
    /** Stakes that would open below this start at this price instead. */
    minimumStartingPrice: creditsSchema.default(100),
    defaultBidIncrement: creditsSchema.default(100),
    timerSeconds: wholeNumber(5, 300).default(20),
    antiSniping: antiSnipingSchema.prefault({}),
    /** Null means items come from every category. */
    categorySlug: z.string().max(60).nullable().default(null),
    itemCount: wholeNumber(1, 50).default(10),
    allowSpectators: z.boolean().default(true),
    allowChat: z.boolean().default(true),
  })
  .refine((c) => c.minParticipants <= c.maxParticipants, {
    path: ['minParticipants'],
    message: 'Minimum players cannot be more than maximum players.',
  })
  .refine((c) => !c.antiSniping.enabled || c.antiSniping.triggerWindowSeconds <= c.timerSeconds, {
    path: ['antiSniping', 'triggerWindowSeconds'],
    message: 'The late-bid window cannot be longer than the item timer.',
  })
  .refine((c) => c.defaultBidIncrement <= c.startingBudget, {
    path: ['defaultBidIncrement'],
    message: 'The bid increment cannot be more than the starting budget.',
  })
  .refine((c) => c.minimumStartingPrice <= c.startingBudget, {
    path: ['minimumStartingPrice'],
    message: 'The lowest starting price cannot be more than the starting budget.',
  });
export type AuctionConfig = z.infer<typeof auctionConfigSchema>;
