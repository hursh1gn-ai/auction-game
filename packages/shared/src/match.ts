import { z } from 'zod';
import { avatarKeySchema } from './account.ts';
import { catalogueItemSchema } from './catalogue.ts';

/** The match's own copy of a catalogue item. */
export const itemSnapshotSchema = catalogueItemSchema.omit({ id: true, startingPrice: true });
export type ItemSnapshot = z.infer<typeof itemSnapshotSchema>;

export const matchItemSchema = z.object({
  id: z.uuid(),
  number: z.int(),
  startingPrice: z.int(),
  snapshot: itemSnapshotSchema,
  /** A hint about the secret value. Null in matches from before items had one. */
  valueHint: z.object({ low: z.int(), high: z.int() }).nullable(),
});

export const bidViewSchema = z.object({
  id: z.uuid(),
  sequence: z.int(),
  userId: z.uuid(),
  displayName: z.string(),
  amount: z.int(),
  acceptedAt: z.iso.datetime(),
});

export const matchPlayerSchema = z.object({
  userId: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  avatarKey: avatarKeySchema,
  connected: z.boolean(),
  /** Gave up their place. Their purchases still count. */
  left: z.boolean(),
  startingBudget: z.int(),
  spent: z.int(),
  reserved: z.int(),
  available: z.int(),
  itemsWon: z.int(),
});
export type MatchPlayer = z.infer<typeof matchPlayerSchema>;

export const matchViewSchema = z.object({
  id: z.uuid(),
  itemCount: z.int(),
  /** The item being sold, or the one that was just decided. */
  item: matchItemSchema.extend({
    status: z.enum(['IN_AUCTION', 'SOLD', 'UNSOLD']),
    /** Newest first. The first is the highest. */
    bids: z.array(bidViewSchema),
    minimumNextBid: z.int(),
  }),
  /** When the item closes or, between items, when the next one opens. Null while paused. */
  dueAt: z.iso.datetime().nullable(),
  pausedRemainingMs: z.int().nullable(),
  /** The match finishes after this item. */
  ending: z.boolean(),
  players: z.array(matchPlayerSchema),
});
export type MatchView = z.infer<typeof matchViewSchema>;

export const placeBidSchema = z.strictObject({
  roomId: z.uuid(),
  matchItemId: z.uuid(),
  amount: z.int().positive(),
  /** Chosen by the browser. Sending the same request again can never place a second bid. */
  clientRequestId: z.uuid(),
});
export type PlaceBid = z.infer<typeof placeBidSchema>;

export const bidRejectionCodes = [
  'NOT_IN_ROOM',
  'ROOM_NOT_IN_PROGRESS',
  'ITEM_NOT_ACTIVE',
  'BID_TOO_LOW',
  'INVALID_INCREMENT',
  'INSUFFICIENT_BUDGET',
  'BID_AFTER_DEADLINE',
  'DUPLICATE_REQUEST',
  'RATE_LIMITED',
  'USER_NOT_ELIGIBLE',
  'SERVER_BUSY',
] as const;
export type BidRejectionCode = (typeof bidRejectionCodes)[number];

export const bidReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), bidId: z.uuid(), amount: z.int() }),
  z.object({ ok: z.literal(false), code: z.enum(bidRejectionCodes), message: z.string() }),
]);
export type BidReply = z.infer<typeof bidReplySchema>;

/** Only for finished matches, because it gives the secret value away. */
export const revealedItemSchema = matchItemSchema.extend({ value: z.int().nullable() });

export const matchResultsSchema = z.object({
  matchId: z.uuid(),
  roomName: z.string(),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  /** The winner comes first. */
  players: z.array(
    matchPlayerSchema.extend({
      purchases: z.array(revealedItemSchema.extend({ price: z.int() })),
      /** Null in matches from before items had a value. */
      outcome: z
        .object({
          place: z.int(),
          itemValue: z.int(),
          /** Credits left plus the value of the items. */
          total: z.int(),
          /** Value of the items minus what they cost. */
          profit: z.int(),
        })
        .nullable(),
    }),
  ),
  unsold: z.array(revealedItemSchema),
  /** The match ended before these came up. */
  notOffered: z.array(revealedItemSchema),
});
export type MatchResults = z.infer<typeof matchResultsSchema>;
