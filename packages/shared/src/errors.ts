import { z } from 'zod';

export const errorCodes = [
  'BAD_REQUEST',
  'INVALID_INPUT',
  'UNKNOWN_ORIGIN',
  'NOT_SIGNED_IN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'EMAIL_TAKEN',
  'USERNAME_TAKEN',
  'WRONG_CREDENTIALS',
  'WRONG_PASSWORD',
  'ACCOUNT_BLOCKED',
  'RESET_LINK_INVALID',
  'RESET_UNAVAILABLE',
  'DISPLAY_NAME_COOLDOWN',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'ROOM_STARTED',
  'ROOM_LOCKED',
  'ALREADY_IN_ROOM',
  'REMOVED_FROM_ROOM',
  'HOST_ONLY',
  'NOT_READY',
  'NOT_IN_PROGRESS',
  'ITEM_HAS_BIDS',
  'NOT_FOR_SALE',
  'CHAT_OFF',
  'CHAT_MUTED',
  'SPECTATORS_OFF',
  'STAFF_ONLY',
  'SIGN_IN_AGAIN',
  'CONFLICT',
  'SERVER_BUSY',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    requestId: z.string(),
    /** Messages for individual form fields, keyed by field name. */
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
