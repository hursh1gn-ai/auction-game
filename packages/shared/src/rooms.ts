import { z } from 'zod';
import { avatarKeySchema } from './account.ts';
import { auctionConfigSchema } from './auction-config.ts';
import { matchViewSchema } from './match.ts';

/** No 0, O, 1, I or L, which are easily confused when read aloud or copied by hand. */
export const JOIN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const JOIN_CODE_LENGTH = 8;

export const joinCodeSchema = z
  .string()
  .max(40)
  .transform((code) => code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine(
    (code) =>
      code.length === JOIN_CODE_LENGTH && [...code].every((c) => JOIN_CODE_ALPHABET.includes(c)),
    `Enter the ${JOIN_CODE_LENGTH}-character room code.`,
  );
export const formatJoinCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export const roomStatuses = [
  'WAITING',
  'READY_CHECK',
  'IN_PROGRESS',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
] as const;
export const roomStatusSchema = z.enum(roomStatuses);
export const roomVisibilitySchema = z.enum(['PRIVATE', 'PUBLIC']);

export const roomSettingsSchema = z.strictObject({
  name: z
    .string()
    .normalize('NFKC')
    .trim()
    .min(3, 'Use at least 3 characters.')
    .max(40, 'Use at most 40 characters.')
    .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u, 'Use only ordinary letters, numbers and symbols.'),
  visibility: roomVisibilitySchema,
  config: auctionConfigSchema,
});
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export const participantSchema = z.object({
  userId: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  avatarKey: avatarKeySchema,
  ready: z.boolean(),
  connected: z.boolean(),
  /** The host has muted this person in the chat of this room. */
  muted: z.boolean(),
});
export type Participant = z.infer<typeof participantSchema>;

/** Everything a member may know about a room. The sequence rises by one with every change. */
export const roomViewSchema = z.object({
  id: z.uuid(),
  sequence: z.int(),
  status: roomStatusSchema,
  name: z.string(),
  visibility: roomVisibilitySchema,
  /** Null once the room has closed. */
  joinCode: z.string().nullable(),
  hostUserId: z.uuid(),
  config: auctionConfigSchema,
  categoryName: z.string().nullable(),
  /** In the order they joined. */
  participants: z.array(participantSchema),
  spectatorCount: z.int(),
  /** Null until the auction starts. */
  match: matchViewSchema.nullable(),
});
export type RoomView = z.infer<typeof roomViewSchema>;

/** What someone may see before they join. */
export const roomPreviewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  hostName: z.string(),
  participantCount: z.int(),
  /** Null when the room can be joined. */
  closedTo: z.enum(['FULL', 'STARTED']).nullable(),
  /** The auction is running and lets others watch. */
  canWatch: z.boolean(),
  config: auctionConfigSchema,
  categoryName: z.string().nullable(),
});
export type RoomPreview = z.infer<typeof roomPreviewSchema>;
export const publicRoomsSchema = z.object({ rooms: z.array(roomPreviewSchema) });
export const currentRoomSchema = z.object({
  room: z.object({ id: z.uuid(), name: z.string() }).nullable(),
});

export const roomEventTypes = [
  'participant_joined',
  'participant_left',
  'participant_ready_changed',
  'participant_connection_changed',
  'participant_muted',
  'spectators_changed',
  'host_changed',
  'room_settings_changed',
  'ready_check_started',
  'ready_check_cancelled',
  'room_closed',
  'auction_started',
  'item_opened',
  'bid_accepted',
  'timer_extended',
  'item_sold',
  'item_unsold',
  'auction_paused',
  'auction_resumed',
  'auction_ending',
  'market_opened',
  'market_moved',
  'stake_sold',
  'auction_completed',
] as const;
export type RoomEventType = (typeof roomEventTypes)[number];

/**
 * Sent to everyone in the room. It carries the whole room, so a client that missed an event is
 * correct again after the next one, and only has to ignore sequences it has already passed.
 */
export const roomEventSchema = z.object({
  payload: z.record(z.string(), z.unknown()),
  room: roomViewSchema,
});
export type RoomEvent = z.infer<typeof roomEventSchema>;

export type JoinChannelReply =
  { ok: true; room: RoomView } | { ok: false; code: string; message: string };

/** Reasons the match cannot start, in words for the host. Empty means it can. */
export function startBlockers({ config, participants, hostUserId }: RoomView): string[] {
  const blockers: string[] = [];
  const missing = config.minParticipants - participants.length;
  if (missing > 0)
    blockers.push(`Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}.`);
  const offline = participants.filter((p) => !p.connected);
  if (offline.length) blockers.push(`Offline: ${offline.map((p) => p.displayName).join(', ')}.`);
  // The host shows that they are ready by starting the match.
  const waiting = participants.filter((p) => !p.ready && p.connected && p.userId !== hostUserId);
  if (waiting.length) blockers.push(`Not ready: ${waiting.map((p) => p.displayName).join(', ')}.`);
  return blockers;
}
