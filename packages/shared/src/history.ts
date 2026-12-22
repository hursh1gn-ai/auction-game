import { z } from 'zod';
import { itemSnapshotSchema } from './match.ts';
import { roomPreviewSchema } from './rooms.ts';

const page = z.coerce.number().int().min(1).max(10_000).default(1);
export const pageQuerySchema = z.object({ page });
export const ledgerQuerySchema = z.object({ page, matchId: z.uuid().optional() });
export const pageOf = <T extends z.ZodType>(row: T) =>
  z.object({ rows: z.array(row), page: z.int(), pageCount: z.int(), total: z.int() });

/** Finished matches the signed-in player took part in, newest first. */
export const matchHistorySchema = pageOf(
  z.object({
    matchId: z.uuid(),
    roomName: z.string(),
    completedAt: z.iso.datetime(),
    itemCount: z.int(),
    players: z.array(z.string()),
    itemsWon: z.int(),
    spent: z.int(),
    left: z.boolean(),
  }),
);
export type MatchHistory = z.infer<typeof matchHistorySchema>;

/** Every accepted bid of one match, in order. */
export const bidHistorySchema = pageOf(
  z.object({
    id: z.uuid(),
    itemNumber: z.int(),
    itemName: itemSnapshotSchema.shape.name,
    userId: z.uuid(),
    displayName: z.string(),
    amount: z.int(),
    acceptedAt: z.iso.datetime(),
  }),
);
export type BidHistory = z.infer<typeof bidHistorySchema>;

export const ledgerTypes = [
  'MATCH_BUDGET_GRANT',
  'BID_RESERVATION',
  'BID_RESERVATION_RELEASE',
  'ITEM_PURCHASE',
  'MATCH_ADJUSTMENT',
  'MATCH_REFUND',
  'STAKE_SALE',
] as const;
/** The signed-in player's own credit changes, newest first. */
export const ledgerSchema = pageOf(
  z.object({
    id: z.uuid(),
    matchId: z.uuid(),
    roomName: z.string(),
    type: z.enum(ledgerTypes),
    /** Negative when it lowers the available credits. */
    change: z.int(),
    itemName: z.string().nullable(),
    createdAt: z.iso.datetime(),
  }),
);
export type Ledger = z.infer<typeof ledgerSchema>;

/** The open or running rematch of a match, if someone has asked for one. */
export const rematchSchema = z.object({ rematch: roomPreviewSchema.nullable() });
