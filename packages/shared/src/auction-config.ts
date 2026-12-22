import { z } from 'zod';

/** Integer credits. Capped well below Number.MAX_SAFE_INTEGER so sums stay exact. */
export const creditsSchema = z.int().min(1).max(1_000_000_000);

const antiSnipingSchema = z.strictObject({
  enabled: z.boolean().default(true),
  triggerWindowSeconds: z.int().min(1).max(60).default(5),
  extensionSeconds: z.int().min(1).max(60).default(10),
  maxTotalExtensionSeconds: z.int().min(0).max(600).default(60),
});

/** Room settings from Appendix A of the specification, with the server's allowed ranges. */
export const auctionConfigSchema = z
  .strictObject({
    mode: z.literal('CLASSIC_ASCENDING').default('CLASSIC_ASCENDING'),
    visibility: z.enum(['PRIVATE', 'PUBLIC']).default('PRIVATE'),
    minParticipants: z.int().min(2).max(10).default(2),
    maxParticipants: z.int().min(2).max(10).default(10),
    startingBudget: creditsSchema.default(100_000),
    defaultBidIncrement: creditsSchema.default(100),
    timerSeconds: z.int().min(5).max(300).default(20),
    antiSniping: antiSnipingSchema.prefault({}),
    allowSpectators: z.boolean().default(true),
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
  });
export type AuctionConfig = z.infer<typeof auctionConfigSchema>;
