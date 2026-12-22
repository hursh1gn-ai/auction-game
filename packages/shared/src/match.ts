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
  /** The part of the company that is for sale. Null in matches from before there were stakes. */
  stake: z.object({ percent: z.int(), worth: z.int() }).nullable(),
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
  /** From selling stakes after the auction. Part of what is available. */
  earned: z.int(),
  available: z.int(),
  itemsWon: z.int(),
});
export type MatchPlayer = z.infer<typeof matchPlayerSchema>;

const ownedStakeSchema = z.object({
  percent: z.int(),
  /** What the stake was worth at the auction, then after each round that has happened. */
  worths: z.array(z.int()).min(1),
  /** Set once the owner has sold it. `round` is the latest round that had happened by then. */
  sale: z.object({ round: z.int(), amount: z.int() }).nullable(),
});

/** The made-up stock market that opens after the last item. It never holds a future price. */
export const marketViewSchema = z.object({
  /** How many times the prices have moved. */
  round: z.int(),
  rounds: z.int(),
  /** About the coming move. It is usually right, but not always. */
  news: z.array(
    z.object({ matchItemId: z.uuid(), kind: z.enum(['GOOD', 'BAD']), headline: z.string() }),
  ),
  stakes: z.array(
    ownedStakeSchema.extend({
      /** The match item it was bought as. */
      id: z.uuid(),
      snapshot: itemSnapshotSchema,
      ownerId: z.uuid(),
      paid: z.int(),
    }),
  ),
});
export type MarketView = z.infer<typeof marketViewSchema>;
export type MarketStake = MarketView['stakes'][number];

export const sellStakeSchema = z.strictObject({
  matchItemId: z.uuid(),
  /** The price the player saw, so that nobody sells at one they did not agree to. */
  worth: z.int().positive(),
});
export type SellStake = z.infer<typeof sellStakeSchema>;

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
  /** Null during the auction. */
  market: marketViewSchema.nullable(),
  /**
   * When the item closes, when the next one opens or, in the market, when the prices move. Null
   * while paused.
   */
  dueAt: z.iso.datetime().nullable(),
  pausedRemainingMs: z.int().nullable(),
  /** The auction ends after this item or, in the market, the match ends after this round. */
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

/** Only for finished matches. */
export const finishedItemSchema = matchItemSchema.extend({
  /** What it brought in or is worth at the end. Null in matches from before items had a value. */
  value: z.int().nullable(),
});

export const matchResultsSchema = z.object({
  matchId: z.uuid(),
  roomName: z.string(),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  /** The winner comes first. */
  players: z.array(
    matchPlayerSchema.extend({
      purchases: z.array(
        finishedItemSchema.extend({
          price: z.int(),
          /** Null in matches from before there were stakes. */
          market: ownedStakeSchema.nullable(),
        }),
      ),
      /** Null in matches from before items had a value. */
      outcome: z
        .object({
          place: z.int(),
          itemValue: z.int(),
          /** Credits left after the auction, plus the value of the items. */
          total: z.int(),
          /** Value of the items minus what they cost. */
          profit: z.int(),
        })
        .nullable(),
    }),
  ),
  unsold: z.array(finishedItemSchema),
  /** The match ended before these came up. */
  notOffered: z.array(finishedItemSchema),
});
export type MatchResults = z.infer<typeof matchResultsSchema>;
