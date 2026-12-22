import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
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

export const userRole = pgEnum('user_role', ['PLAYER', 'MODERATOR', 'ADMIN']);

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
  role: userRole('role').notNull().default('PLAYER'),
  chatMutedUntil: timestamp('chat_muted_until', { withTimezone: true }),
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
    /** Set when this room was opened to play that match again. */
    rematchOf: uuid('rematch_of').references((): AnyPgColumn => matches.id),
    ...timestamps,
  },
  (t) => [
    index('rooms_status_visibility_created_idx').on(t.status, t.visibility, t.createdAt),
    // Everyone who asks for a rematch ends up in the same room.
    uniqueIndex('rooms_one_open_rematch')
      .on(t.rematchOf)
      .where(sql`${t.status} not in ('COMPLETED', 'CANCELLED')`),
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
    /** Muted in the chat of this room by its host. */
    muted: boolean('muted').notNull().default(false),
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

/** People who may watch a room. They never count as participants. */
export const roomSpectators = pgTable(
  'room_spectators',
  {
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** True while at least one of their browsers is connected. */
    watching: boolean('watching').notNull().default(false),
    createdAt: timestamps.createdAt,
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] })],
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

export const matches = pgTable('matches', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The room holds the status. A rematch opens a new room, so each room has at most one match. */
  roomId: uuid('room_id')
    .notNull()
    .unique()
    .references(() => rooms.id),
  config: jsonb('config').$type<Record<string, unknown>>().notNull(),
  /** Set between items. */
  nextItemAt: timestamp('next_item_at', { withTimezone: true }),
  /** Set while paused: how long the open item, or the break between items, had left. */
  pausedRemainingMs: integer('paused_remaining_ms'),
  /** The host asked to finish after the current item, or after the current market round. */
  ending: boolean('ending').notNull().default(false),
  /** How many times the made-up market has moved. Null until it opens, after the last item. */
  marketRound: integer('market_round'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export const matchItemStatus = pgEnum('match_item_status', [
  'SELECTED_FOR_MATCH',
  'IN_AUCTION',
  'SOLD',
  'UNSOLD',
]);

export const matchItems = pgTable(
  'match_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id),
    catalogueItemId: uuid('catalogue_item_id')
      .notNull()
      .references(() => catalogueItems.id),
    /** A copy, so later catalogue edits cannot change this match. */
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    startingPrice: bigint('starting_price', { mode: 'number' }).notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    status: matchItemStatus('status').notNull().default('SELECTED_FOR_MATCH'),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    extendedMs: integer('extended_ms').notNull().default(0),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    soldPrice: bigint('sold_price', { mode: 'number' }),
    /** The percentage of the company that is sold. Null in matches from before there were stakes. */
    stakePercent: integer('stake_percent'),
    /** What the stake is worth when it is auctioned. Everyone can see it. */
    stakeWorth: bigint('stake_worth', { mode: 'number' }),
    /** These three are only set in matches from before there were stakes. */
    hiddenValue: bigint('hidden_value', { mode: 'number' }),
    valueLow: bigint('value_low', { mode: 'number' }),
    valueHigh: bigint('value_high', { mode: 'number' }),
  },
  (t) => [
    unique('match_items_match_sequence_unique').on(t.matchId, t.sequenceNumber),
    uniqueIndex('match_items_one_open')
      .on(t.matchId)
      .where(sql`${t.status} = 'IN_AUCTION'`),
    check('match_items_price_positive', sql`${t.startingPrice} > 0`),
    check(
      'match_items_value_in_hint',
      sql`(${t.hiddenValue} is null and ${t.valueLow} is null and ${t.valueHigh} is null) or (${t.valueLow} > 0 and ${t.hiddenValue} between ${t.valueLow} and ${t.valueHigh})`,
    ),
    check(
      'match_items_stake_whole',
      sql`(${t.stakePercent} is null) = (${t.stakeWorth} is null) and (${t.stakePercent} is null or (${t.stakePercent} between 1 and 100 and ${t.stakeWorth} > 0))`,
    ),
    check('match_items_sold_has_price', sql`(${t.status} = 'SOLD') = (${t.soldPrice} is not null)`),
  ],
);

/** Accepted bids only. Rows are never changed or removed; a database trigger enforces it. */
export const bids = pgTable(
  'bids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchItemId: uuid('match_item_id')
      .notNull()
      .references(() => matchItems.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    clientRequestId: uuid('client_request_id').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    unique('bids_item_sequence_unique').on(t.matchItemId, t.sequenceNumber),
    unique('bids_user_request_unique').on(t.userId, t.clientRequestId),
    check('bids_amount_positive', sql`${t.amount} > 0`),
  ],
);

export const wallets = pgTable(
  'wallets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    startingBudget: bigint('starting_budget', { mode: 'number' }).notNull(),
    completedSpend: bigint('completed_spend', { mode: 'number' }).notNull().default(0),
    reservedAmount: bigint('reserved_amount', { mode: 'number' }).notNull().default(0),
    /** From selling stakes. The market opens after the last bid, so it never pays for one. */
    saleIncome: bigint('sale_income', { mode: 'number' }).notNull().default(0),
  },
  (t) => [
    unique('wallets_match_user_unique').on(t.matchId, t.userId),
    index('wallets_user_id_idx').on(t.userId),
    check(
      'wallets_never_overdrawn',
      sql`${t.completedSpend} >= 0 and ${t.reservedAmount} >= 0 and ${t.completedSpend} + ${t.reservedAmount} <= ${t.startingBudget}`,
    ),
    check('wallets_sale_income_not_negative', sql`${t.saleIncome} >= 0`),
  ],
);

export const ledgerType = pgEnum('ledger_type', [
  'MATCH_BUDGET_GRANT',
  'BID_RESERVATION',
  'BID_RESERVATION_RELEASE',
  'ITEM_PURCHASE',
  'MATCH_ADJUSTMENT',
  'MATCH_REFUND',
  'STAKE_SALE',
]);

/** Every change to a wallet. Rows are never changed or removed; a database trigger enforces it. */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    walletId: uuid('wallet_id')
      .notNull()
      .references(() => wallets.id),
    type: ledgerType('type').notNull(),
    /** Always positive. The type says whether it adds to or takes from the available credits. */
    amount: bigint('amount', { mode: 'number' }).notNull(),
    matchItemId: uuid('match_item_id').references(() => matchItems.id),
    /** Names the one event this entry records, so it can never be written twice. */
    idempotencyKey: text('idempotency_key').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index('ledger_entries_wallet_created_idx').on(t.walletId, t.createdAt),
    check('ledger_entries_amount_positive', sql`${t.amount} > 0`),
  ],
);

export const ownerships = pgTable(
  'ownerships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id),
    matchItemId: uuid('match_item_id')
      .notNull()
      .unique()
      .references(() => matchItems.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    purchasePrice: bigint('purchase_price', { mode: 'number' }).notNull(),
    acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ownerships_match_user_idx').on(t.matchId, t.userId)],
);

/**
 * What each sold stake is worth after each round of the made-up market. A row is only written when
 * its round happens, so there is never a future price to leak. Rows are never changed.
 */
export const stakePrices = pgTable(
  'stake_prices',
  {
    matchItemId: uuid('match_item_id')
      .notNull()
      .references(() => matchItems.id),
    round: integer('round').notNull(),
    worth: bigint('worth', { mode: 'number' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchItemId, t.round] }),
    check('stake_prices_positive', sql`${t.round} > 0 and ${t.worth} > 0`),
  ],
);

export const newsKind = pgEnum('news_kind', ['GOOD', 'BAD']);

/** Made-up news, shown while players wait for the round it is about. Rows are never changed. */
export const marketNews = pgTable(
  'market_news',
  {
    matchItemId: uuid('match_item_id')
      .notNull()
      .references(() => matchItems.id),
    round: integer('round').notNull(),
    kind: newsKind('kind').notNull(),
    headline: text('headline').notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchItemId, t.round] })],
);

/** Stakes that their owner sold back to the market. Each can be sold once. Rows are never changed. */
export const stakeSales = pgTable('stake_sales', {
  matchItemId: uuid('match_item_id')
    .primaryKey()
    .references(() => ownerships.matchItemId),
  /** The latest round that had happened, so its price is what the owner got. */
  round: integer('round').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  soldAt: timestamp('sold_at', { withTimezone: true }).notNull(),
});

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    body: text('body').notNull(),
    /** Hidden by staff. The text stays as evidence. */
    hidden: boolean('hidden').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [index('chat_messages_room_created_idx').on(t.roomId, t.createdAt)],
);

/** The blocker does not see the other person's chat messages. */
export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('user_blocks_blocked_idx').on(t.blockedId),
    check('user_blocks_not_self', sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

export const reportReason = pgEnum('report_reason', [
  'THREATS',
  'HARASSMENT',
  'CHEATING',
  'NAME',
  'SPAM',
  'OTHER',
]);
export const reportStatus = pgEnum('report_status', ['OPEN', 'RESOLVED', 'DISMISSED']);

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id),
    targetId: uuid('target_id')
      .notNull()
      .references(() => users.id),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id),
    messageId: uuid('message_id').references(() => chatMessages.id),
    reason: reportReason('reason').notNull(),
    details: text('details').notNull(),
    status: reportStatus('status').notNull().default('OPEN'),
    resolution: text('resolution'),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    // Repeating a report does not make the queue longer.
    uniqueIndex('reports_one_open')
      .on(t.reporterId, t.targetId, t.roomId)
      .where(sql`${t.status} = 'OPEN'`),
    index('reports_status_created_idx').on(t.status, t.createdAt),
    index('reports_target_idx').on(t.targetId),
  ],
);

export const announcements = pgTable('announcements', {
  id: uuid('id').primaryKey().defaultRandom(),
  body: text('body').notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  createdAt: timestamps.createdAt,
});

/** Every staff action. Rows are never changed or removed; a database trigger enforces it. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Null for the command line. */
    actorId: uuid('actor_id').references(() => users.id),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    targetName: text('target_name').notNull(),
    reason: text('reason').notNull(),
    before: jsonb('before').$type<Record<string, unknown>>(),
    after: jsonb('after').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    index('audit_log_created_idx').on(t.createdAt),
    index('audit_log_target_idx').on(t.targetType, t.targetId),
  ],
);
