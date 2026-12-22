import { z } from 'zod';
import { userRoleSchema } from './account.ts';
import { creditsSchema } from './auction-config.ts';
import { catalogueItemSchema } from './catalogue.ts';
import { chatMessageSchema, reportReasons } from './chat.ts';
import { pageOf, pageQuerySchema } from './history.ts';
import { roomStatusSchema, roomVisibilitySchema } from './rooms.ts';

/** Shown to other staff in the log, never to players. */
export const reasonSchema = z
  .string()
  .trim()
  .min(5, 'Give a reason of at least 5 characters.')
  .max(500, 'Use at most 500 characters.');
const search = z.string().trim().max(60).default('');

export const overviewSchema = z.object({
  recentPlayers: z.int(),
  connections: z.int(),
  openLobbies: z.int(),
  runningMatches: z.int(),
  openReports: z.int(),
  uptimeSeconds: z.int(),
});

export const userStatuses = ['ACTIVE', 'SUSPENDED', 'BANNED', 'PENDING_DELETION'] as const;
const staffUserSchema = z.object({
  id: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  role: userRoleSchema,
  status: z.enum(userStatuses),
  chatMutedUntil: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});
export type StaffUser = z.infer<typeof staffUserSchema>;
export const staffUserQuerySchema = pageQuerySchema.extend({ search });
export const staffUsersSchema = pageOf(staffUserSchema);

export const auditEntrySchema = z.object({
  id: z.uuid(),
  /** Null for the command line. */
  actor: z.string().nullable(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  targetName: z.string(),
  reason: z.string(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export const auditLogSchema = pageOf(auditEntrySchema);

export const reportStatuses = ['OPEN', 'RESOLVED', 'DISMISSED'] as const;
export const staffReportSchema = z.object({
  id: z.uuid(),
  status: z.enum(reportStatuses),
  severity: z.enum(['HIGH', 'NORMAL']),
  reason: z.enum(reportReasons),
  details: z.string(),
  reporter: z.string(),
  target: z.object({ id: z.uuid(), username: z.string(), displayName: z.string() }),
  roomId: z.uuid(),
  message: z.object({ id: z.uuid(), text: z.string(), hidden: z.boolean() }).nullable(),
  resolution: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type StaffReport = z.infer<typeof staffReportSchema>;
export const staffReportQuerySchema = pageQuerySchema.extend({
  status: z.enum(reportStatuses).default('OPEN'),
});
export const staffReportsSchema = pageOf(staffReportSchema);
export const staffUserDetailSchema = z.object({
  user: staffUserSchema,
  log: z.array(auditEntrySchema),
  reports: z.array(staffReportSchema),
});

export const userActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('mute'),
    hours: z
      .int()
      .min(1)
      .max(24 * 30),
    reason: reasonSchema,
  }),
  z.strictObject({ action: z.literal('unmute'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('suspend'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('ban'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('restore'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('set-role'), role: userRoleSchema, reason: reasonSchema }),
]);
export type UserAction = z.infer<typeof userActionSchema>;

export const reportDecisionSchema = z.strictObject({
  status: z.enum(['RESOLVED', 'DISMISSED']),
  reason: reasonSchema,
});
export const reasonInputSchema = z.strictObject({ reason: reasonSchema });

const staffRoomSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: roomStatusSchema,
  visibility: roomVisibilitySchema,
  host: z.string(),
  playerCount: z.int(),
  createdAt: z.iso.datetime(),
});
export const staffRoomsSchema = pageOf(staffRoomSchema);
export const staffRoomDetailSchema = z.object({
  room: staffRoomSchema,
  players: z.array(
    z.object({ id: z.uuid(), username: z.string(), displayName: z.string(), active: z.boolean() }),
  ),
  events: pageOf(
    z.object({
      sequence: z.int(),
      type: z.string(),
      payload: z.record(z.string(), z.unknown()),
      createdAt: z.iso.datetime(),
    }),
  ),
});
/** Private conversation. Opening it is written to the log. */
export const staffChatSchema = z.object({
  messages: z.array(chatMessageSchema.extend({ hidden: z.boolean() })),
});

export const catalogueStatuses = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const staffItemSchema = catalogueItemSchema.extend({
  status: z.enum(catalogueStatuses),
});
export type StaffItem = z.infer<typeof staffItemSchema>;
export const staffItemsSchema = pageOf(staffItemSchema);
export const staffItemQuerySchema = pageQuerySchema.extend({
  search,
  status: z.enum(catalogueStatuses).optional(),
});
export const staffCategoriesSchema = z.object({
  categories: z.array(z.object({ slug: z.string(), name: z.string() })),
});
const nameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(60, 'Use at most 60 characters.');
export const categoryInputSchema = z.strictObject({ name: nameSchema });
export const itemInputSchema = z.strictObject({
  name: nameSchema,
  description: z.string().trim().max(500, 'Use at most 500 characters.'),
  categorySlug: z.string().min(1, 'Choose a category.').max(60),
  startingPrice: creditsSchema,
  tags: z
    .array(
      z.string().trim().toLowerCase().min(1).max(30, 'Each tag can have at most 30 characters.'),
    )
    .max(10, 'Use at most 10 tags.'),
  status: z.enum(catalogueStatuses),
});
export type ItemInput = z.infer<typeof itemInputSchema>;

export const announcementInputSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(5, 'Use at least 5 characters.')
    .max(200, 'Use at most 200 characters.'),
  hours: z
    .int()
    .min(1)
    .max(24 * 14),
});
export const announcementSchema = z.object({
  announcement: z.object({ id: z.uuid(), text: z.string(), endsAt: z.iso.datetime() }).nullable(),
});
