import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const userStatus = pgEnum('user_status', [
  'ACTIVE',
  'SUSPENDED',
  'BANNED',
  'PENDING_DELETION',
]);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Always lower case, so the unique constraint ignores capital letters. */
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  displayNameChangedAt: timestamp('display_name_changed_at', { withTimezone: true }),
  avatarKey: text('avatar_key'),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  status: userStatus('status').notNull().default('ACTIVE'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
});

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  reducedMotion: boolean('reduced_motion').notNull().default(false),
  updatedAt: timestamps.updatedAt,
});

// Sessions, accounts and verifications belong to Better Auth, which sets their property names.
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    token: text('token').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    ...timestamps,
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    /** Password hash, for accounts that sign in with a password. */
    password: text('password'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    ...timestamps,
  },
  (t) => [
    unique('accounts_provider_account_unique').on(t.providerId, t.accountId),
    index('accounts_user_id_idx').on(t.userId),
  ],
);

export const verifications = pgTable(
  'verifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

/**
 * Catalogue status only. What happens to an item during a match (in auction, sold, unsold)
 * belongs to the match's own copy of the item, so a sale never changes the catalogue.
 */
export const catalogueStatus = pgEnum('catalogue_status', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  ...timestamps,
});

export const catalogueItems = pgTable(
  'catalogue_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    /** Null means the app shows its placeholder image. */
    imageKey: text('image_key'),
    startingPrice: bigint('starting_price', { mode: 'number' }).notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    status: catalogueStatus('status').notNull().default('DRAFT'),
    ...timestamps,
  },
  (t) => [
    check('catalogue_items_starting_price_range', sql`${t.startingPrice} between 1 and 1000000000`),
    index('catalogue_items_status_category_idx').on(t.status, t.categoryId),
  ],
);

export const roomStatus = pgEnum('room_status', [
  'WAITING',
  'READY_CHECK',
  'IN_PROGRESS',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
]);
export const roomVisibility = pgEnum('room_visibility', ['PRIVATE', 'PUBLIC']);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Cleared when the room closes, so a code only ever leads to an open room. */
    joinCode: text('join_code').unique(),
    hostUserId: uuid('host_user_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    visibility: roomVisibility('visibility').notNull(),
    status: roomStatus('status').notNull().default('WAITING'),
    config: jsonb('config').$type<Record<string, unknown>>().notNull(),
    /** Number of the latest row in room_events. */
    eventSequence: integer('event_sequence').notNull().default(0),
    closedReason: text('closed_reason'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('rooms_status_visibility_created_idx').on(t.status, t.visibility, t.createdAt),
    check(
      'rooms_code_only_while_open',
      sql`(${t.status} in ('COMPLETED', 'CANCELLED')) = (${t.joinCode} is null)`,
    ),
  ],
);

export const roomMembers = pgTable(
  'room_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** True while this person holds a seat in an open room. */
    active: boolean('active').notNull().default(true),
    /** The host removed this person, who may not come back. */
    removed: boolean('removed').notNull().default(false),
    ready: boolean('ready').notNull().default(false),
    /** Null while at least one of their browsers is connected. */
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }).defaultNow(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
  },
  (t) => [
    unique('room_members_room_user_unique').on(t.roomId, t.userId),
    uniqueIndex('room_members_one_active_room')
      .on(t.userId)
      .where(sql`${t.active}`),
  ],
);

/** Append-only history of each room. */
export const roomEvents = pgTable(
  'room_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [unique('room_events_room_sequence_unique').on(t.roomId, t.sequence)],
);
