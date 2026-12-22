import { type Database, schema } from '@auction/database';
import {
  announcementInputSchema,
  categoryInputSchema,
  itemInputSchema,
  pageQuerySchema,
  reasonInputSchema,
  reportDecisionSchema,
  staffItemQuerySchema,
  staffReportQuerySchema,
  staffUserQuerySchema,
  userActionSchema,
  type UserRole,
} from '@auction/shared';
import { and, asc, count, desc, eq, gt, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { PgSelect } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError, parseInput } from '../errors.ts';
import type { Live } from '../rooms/live.ts';
import type { Transaction } from '../rooms/match.ts';
import type { RoomService } from '../rooms/service.ts';
import type { RequireSession } from '../session.ts';

const {
  announcements,
  auditLog,
  catalogueItems,
  categories,
  chatMessages,
  reports,
  roomEvents,
  roomMembers,
  rooms,
  sessions,
  users,
} = schema;

const PAGE = 20;
/** Staff tools need a recent password, so an old open session is not enough. */
const RECENT_SIGN_IN_MS = 12 * 60 * 60_000;
const RANK: Record<UserRole, number> = { PLAYER: 0, MODERATOR: 1, ADMIN: 2 };
const idParams = z.object({ id: z.uuid('That is not a valid ID.') });
const notFound = () => new AppError(404, 'NOT_FOUND', 'That does not exist.');

interface Staff {
  id: string;
  role: UserRole;
}
interface Entry {
  action: string;
  targetType: 'player' | 'report' | 'message' | 'room' | 'item' | 'category' | 'announcement';
  targetId: string;
  targetName: string;
  reason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

const slugify = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '') || 'item';
/** position() treats % and _ as ordinary characters, unlike LIKE. */
const contains = (column: SQL | typeof users.username | typeof catalogueItems.name, text: string) =>
  sql`position(lower(${text}) in lower(${column})) > 0`;

/**
 * Staff tools. Every route names the role it needs, and every change is written to the permanent
 * log in the same transaction, so nothing can happen without a record.
 */
export function registerAdminRoutes(
  app: FastifyInstance,
  { db }: Database,
  roomService: RoomService,
  live: Live,
  requireSession: RequireSession,
) {
  async function requireStaff(
    request: FastifyRequest,
    reply: FastifyReply,
    needed: 'MODERATOR' | 'ADMIN',
  ): Promise<Staff> {
    const { userId, signedInAt } = await requireSession(request, reply);
    const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
    if (!user || RANK[user.role] < RANK[needed]) {
      throw new AppError(403, 'STAFF_ONLY', 'You do not have access to this.');
    }
    if (Date.now() - signedInAt.getTime() > RECENT_SIGN_IN_MS) {
      const message = 'Sign out and in again to use the staff tools.';
      throw new AppError(403, 'SIGN_IN_AGAIN', message);
    }
    return { id: userId, role: user.role };
  }

  const record = (
    tx: Transaction | Database['db'],
    staff: Staff,
    { reason = '', ...entry }: Entry,
  ) => tx.insert(auditLog).values({ actorId: staff.id, reason, ...entry });

  /** Runs a query for one page, with the total. */
  async function paged<T extends PgSelect>(
    query: T,
    page: number,
    total: Promise<{ n: number }[]>,
  ) {
    const [rows, [found]] = await Promise.all([query.limit(PAGE).offset((page - 1) * PAGE), total]);
    const all = found?.n ?? 0;
    return {
      rows: rows as Awaited<T>,
      page,
      total: all,
      pageCount: Math.max(1, Math.ceil(all / PAGE)),
    };
  }

  // Overview

  app.get('/api/admin/overview', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const countOf = async (query: PromiseLike<{ n: number }[]>) => (await query)[0]?.n ?? 0;
    const roomCount = (statuses: (typeof rooms.$inferSelect)['status'][]) =>
      countOf(db.select({ n: count() }).from(rooms).where(inArray(rooms.status, statuses)));
    const [recentPlayers, openLobbies, runningMatches, openReports] = await Promise.all([
      countOf(
        db
          .select({ n: count() })
          .from(users)
          .where(gt(users.lastSeenAt, sql`now() - interval '15 minutes'`)),
      ),
      roomCount(['WAITING', 'READY_CHECK']),
      roomCount(['IN_PROGRESS', 'PAUSED']),
      countOf(db.select({ n: count() }).from(reports).where(eq(reports.status, 'OPEN'))),
    ]);
    return {
      recentPlayers,
      connections: live.connectionCount(),
      openLobbies,
      runningMatches,
      openReports,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  });

  // Players. Email addresses are deliberately not shown to staff.

  const userColumns = {
    id: users.id,
    username: users.username,
    displayName: users.displayName,
    role: users.role,
    status: users.status,
    /** Null once the mute has run out. */
    chatMutedUntil:
      sql<Date | null>`case when ${users.chatMutedUntil} > now() then ${users.chatMutedUntil} end`.mapWith(
        users.chatMutedUntil,
      ),
    createdAt: users.createdAt,
    lastSeenAt: users.lastSeenAt,
  };

  app.get('/api/admin/users', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const { search, page } = parseInput(staffUserQuerySchema, request.query);
    const where = search
      ? or(contains(users.username, search), contains(sql`${users.displayName}`, search))
      : undefined;
    return paged(
      db.select(userColumns).from(users).where(where).orderBy(asc(users.username)).$dynamic(),
      page,
      db.select({ n: count() }).from(users).where(where),
    );
  });

  const logQuery = (where: SQL | undefined) =>
    db
      .select({
        id: auditLog.id,
        actor: users.username,
        action: auditLog.action,
        targetType: auditLog.targetType,
        targetId: auditLog.targetId,
        targetName: auditLog.targetName,
        reason: auditLog.reason,
        before: auditLog.before,
        after: auditLog.after,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(users, eq(auditLog.actorId, users.id))
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .$dynamic();

  const isUrgent = sql<boolean>`${reports.reason} in ('THREATS', 'HARASSMENT')`;
  const reportQuery = (where: SQL | undefined) =>
    db
      .select({
        id: reports.id,
        status: reports.status,
        severity: sql<'HIGH' | 'NORMAL'>`case when ${isUrgent} then 'HIGH' else 'NORMAL' end`,
        reason: reports.reason,
        details: reports.details,
        reporter: sql<string>`(select u.username from ${users} u where u.id = ${reports.reporterId})`,
        target: { id: users.id, username: users.username, displayName: users.displayName },
        roomId: reports.roomId,
        message: { id: chatMessages.id, text: chatMessages.body, hidden: chatMessages.hidden },
        resolution: reports.resolution,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .innerJoin(users, eq(reports.targetId, users.id))
      .leftJoin(chatMessages, eq(reports.messageId, chatMessages.id))
      .where(where)
      .orderBy(desc(isUrgent), asc(reports.createdAt), asc(reports.id))
      .$dynamic();

  app.get('/api/admin/users/:id', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const [user] = await db.select(userColumns).from(users).where(eq(users.id, id));
    if (!user) throw notFound();
    const [log, about] = await Promise.all([
      logQuery(and(eq(auditLog.targetType, 'player'), eq(auditLog.targetId, id))).limit(50),
      reportQuery(eq(reports.targetId, id)).limit(50),
    ]);
    return { user, log, reports: about };
  });

  app.post('/api/admin/users/:id/actions', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const input = parseInput(userActionSchema, request.body);
    const adminOnly = input.action === 'ban' || input.action === 'set-role';
    if (adminOnly && staff.role !== 'ADMIN') {
      throw new AppError(403, 'STAFF_ONLY', 'Only an admin can do this.');
    }
    const blocks = input.action === 'suspend' || input.action === 'ban';
    await db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.id, id)).for('update');
      if (!user) throw notFound();
      if (id === staff.id || RANK[user.role] >= RANK[staff.role]) {
        const message = 'You cannot do this to yourself or to staff at your level.';
        throw new AppError(403, 'STAFF_ONLY', message);
      }
      if (input.action === 'restore' && user.status === 'BANNED' && staff.role !== 'ADMIN') {
        throw new AppError(403, 'STAFF_ONLY', 'Only an admin can lift a ban.');
      }
      const set = {
        mute: () => ({
          chatMutedUntil: new Date(Date.now() + ('hours' in input ? input.hours : 0) * 3_600_000),
        }),
        unmute: () => ({ chatMutedUntil: null }),
        suspend: () => ({ status: 'SUSPENDED' as const }),
        ban: () => ({ status: 'BANNED' as const }),
        restore: () => ({ status: 'ACTIVE' as const }),
        'set-role': () => ({ role: 'role' in input ? input.role : user.role }),
      }[input.action]();
      if (user.status === 'PENDING_DELETION' && 'status' in set) {
        throw new AppError(409, 'CONFLICT', 'This account is being deleted.');
      }
      if (input.action === 'suspend' && user.status === 'BANNED') {
        throw new AppError(409, 'CONFLICT', 'This player is already banned.');
      }
      await tx
        .update(users)
        .set({ ...set, updatedAt: sql`now()` })
        .where(eq(users.id, id));
      if (blocks) await tx.delete(sessions).where(eq(sessions.userId, id));
      const before = Object.fromEntries(
        Object.keys(set).map((key) => [key, user[key as keyof typeof user]]),
      );
      await record(tx, staff, {
        action: `player.${input.action}`,
        targetType: 'player',
        targetId: id,
        targetName: user.username,
        reason: input.reason,
        before,
        after: set,
      });
    });
    if (blocks) live.disconnectUser(id);
    return { ok: true };
  });

  // Reports and chat

  app.get('/api/admin/reports', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const { status, page } = parseInput(staffReportQuerySchema, request.query);
    const where = eq(reports.status, status);
    return paged(reportQuery(where), page, db.select({ n: count() }).from(reports).where(where));
  });

  app.post('/api/admin/reports/:id', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const { status, reason } = parseInput(reportDecisionSchema, request.body);
    await db.transaction(async (tx) => {
      const [report] = await tx.select().from(reports).where(eq(reports.id, id)).for('update');
      if (!report) throw notFound();
      if (report.status !== 'OPEN') {
        throw new AppError(409, 'CONFLICT', 'Someone else has already closed this report.');
      }
      if (report.targetId === staff.id) {
        throw new AppError(403, 'STAFF_ONLY', 'Another staff member must decide this report.');
      }
      await tx.update(reports).set({ status, resolution: reason }).where(eq(reports.id, id));
      const [target] = await tx
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, report.targetId));
      await record(tx, staff, {
        action: status === 'RESOLVED' ? 'report.resolve' : 'report.dismiss',
        targetType: 'report',
        targetId: id,
        targetName: target?.username ?? '',
        reason,
        before: { status: 'OPEN' },
        after: { status },
      });
    });
    return { ok: true };
  });

  app.post('/api/admin/messages/:id/hide', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const { reason } = parseInput(reasonInputSchema, request.body);
    const roomId = await db.transaction(async (tx) => {
      const [message] = await tx
        .update(chatMessages)
        .set({ hidden: true })
        .where(and(eq(chatMessages.id, id), eq(chatMessages.hidden, false)))
        .returning();
      if (!message) throw notFound();
      const [author] = await tx
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, message.userId));
      await record(tx, staff, {
        action: 'message.hide',
        targetType: 'message',
        targetId: id,
        targetName: author?.username ?? '',
        reason,
        before: { hidden: false },
        after: { hidden: true },
      });
      return message.roomId;
    });
    live.hideMessage(roomId, id);
    return { ok: true };
  });

  // Rooms

  const roomColumns = {
    id: rooms.id,
    name: rooms.name,
    status: rooms.status,
    visibility: rooms.visibility,
    host: users.username,
    playerCount: sql<number>`(select count(*)::int from ${roomMembers} where ${roomMembers.roomId} = ${rooms.id} and ${roomMembers.active})`,
    createdAt: rooms.createdAt,
  };
  async function requireRoom(id: string) {
    const [room] = await db
      .select(roomColumns)
      .from(rooms)
      .innerJoin(users, eq(rooms.hostUserId, users.id))
      .where(eq(rooms.id, id));
    if (!room) throw notFound();
    return room;
  }

  app.get('/api/admin/rooms', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const { page } = parseInput(pageQuerySchema, request.query);
    const isOpen = sql`${rooms.status} not in ('COMPLETED', 'CANCELLED')`;
    return paged(
      db
        .select(roomColumns)
        .from(rooms)
        .innerJoin(users, eq(rooms.hostUserId, users.id))
        .orderBy(desc(isOpen), desc(rooms.createdAt), desc(rooms.id))
        .$dynamic(),
      page,
      db.select({ n: count() }).from(rooms),
    );
  });

  app.get('/api/admin/rooms/:id', async (request, reply) => {
    await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const { page } = parseInput(pageQuerySchema, request.query);
    const room = await requireRoom(id);
    const [players, events] = await Promise.all([
      db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          active: roomMembers.active,
        })
        .from(roomMembers)
        .innerJoin(users, eq(roomMembers.userId, users.id))
        .where(eq(roomMembers.roomId, id))
        .orderBy(asc(roomMembers.joinedAt)),
      paged(
        db
          .select({
            sequence: roomEvents.sequence,
            type: roomEvents.type,
            payload: roomEvents.payload,
            createdAt: roomEvents.createdAt,
          })
          .from(roomEvents)
          .where(eq(roomEvents.roomId, id))
          .orderBy(desc(roomEvents.sequence))
          .$dynamic(),
        page,
        db.select({ n: count() }).from(roomEvents).where(eq(roomEvents.roomId, id)),
      ),
    ]);
    return { room, players, events };
  });

  // A POST because opening a private conversation is itself recorded.
  app.post('/api/admin/rooms/:id/chat', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'MODERATOR');
    const { id } = parseInput(idParams, request.params);
    const { reason } = parseInput(reasonInputSchema, request.body);
    const room = await requireRoom(id);
    await record(db, staff, {
      action: 'room.read-chat',
      targetType: 'room',
      targetId: id,
      targetName: room.name,
      reason,
    });
    const messages = await db
      .select({
        id: chatMessages.id,
        userId: chatMessages.userId,
        displayName: users.displayName,
        text: chatMessages.body,
        hidden: chatMessages.hidden,
        sentAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(users, eq(chatMessages.userId, users.id))
      .where(eq(chatMessages.roomId, id))
      .orderBy(desc(chatMessages.createdAt))
      .limit(200);
    return { messages: messages.reverse() };
  });

  app.post('/api/admin/rooms/:id/close', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    const { id } = parseInput(idParams, request.params);
    const { reason } = parseInput(reasonInputSchema, request.body);
    await requireRoom(id);
    await roomService.closeByStaff(id, async (tx, room) => {
      await record(tx, staff, {
        action: 'room.close',
        targetType: 'room',
        targetId: id,
        targetName: room.name,
        reason,
        before: { status: room.status },
      });
    });
    return { ok: true };
  });

  // Catalogue. A running match uses its own copy of each item, so edits never reach it.

  const itemColumns = {
    id: catalogueItems.id,
    slug: catalogueItems.slug,
    name: catalogueItems.name,
    description: catalogueItems.description,
    category: { slug: categories.slug, name: categories.name },
    imageUrl: sql<string | null>`'/items/' || ${catalogueItems.imageKey}`,
    startingPrice: catalogueItems.startingPrice,
    tags: catalogueItems.tags,
    attributes: catalogueItems.metadata,
    status: catalogueItems.status,
  };

  app.get('/api/admin/items', async (request, reply) => {
    await requireStaff(request, reply, 'ADMIN');
    const { search, status, page } = parseInput(staffItemQuerySchema, request.query);
    const where = and(
      search ? contains(catalogueItems.name, search) : undefined,
      status ? eq(catalogueItems.status, status) : undefined,
    );
    return paged(
      db
        .select(itemColumns)
        .from(catalogueItems)
        .innerJoin(categories, eq(catalogueItems.categoryId, categories.id))
        .where(where)
        .orderBy(asc(catalogueItems.name), asc(catalogueItems.id))
        .$dynamic(),
      page,
      db.select({ n: count() }).from(catalogueItems).where(where),
    );
  });

  app.get('/api/admin/items/:id', async (request, reply) => {
    await requireStaff(request, reply, 'ADMIN');
    const { id } = parseInput(idParams, request.params);
    const [item] = await db
      .select(itemColumns)
      .from(catalogueItems)
      .innerJoin(categories, eq(catalogueItems.categoryId, categories.id))
      .where(eq(catalogueItems.id, id));
    if (!item) throw notFound();
    return item;
  });

  async function readItem(tx: Transaction, body: unknown) {
    const { categorySlug, ...values } = parseInput(itemInputSchema, body);
    const [category] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, categorySlug));
    if (!category) {
      const message = 'Choose a category from the list.';
      throw new AppError(400, 'INVALID_INPUT', message, { categorySlug: message });
    }
    return { ...values, tags: [...new Set(values.tags)], categoryId: category.id };
  }

  /** Adds a number when another row already uses the plain address. */
  async function freeSlug(
    tx: Transaction,
    table: typeof catalogueItems | typeof categories,
    name: string,
  ) {
    const base = slugify(name);
    // Two people adding the same name at once would otherwise pick the same address.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${base}))`);
    const taken = new Set((await tx.select({ slug: table.slug }).from(table)).map((r) => r.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    return slug;
  }

  app.post('/api/admin/items', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    return db.transaction(async (tx) => {
      const values = await readItem(tx, request.body);
      const slug = await freeSlug(tx, catalogueItems, values.name);
      const [item] = await tx
        .insert(catalogueItems)
        .values({ ...values, slug })
        .returning({ id: catalogueItems.id });
      if (!item) throw new Error('The item was not created');
      await record(tx, staff, {
        action: 'item.create',
        targetType: 'item',
        targetId: item.id,
        targetName: values.name,
        after: values,
      });
      return item;
    });
  });

  app.post('/api/admin/items/:id', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    const { id } = parseInput(idParams, request.params);
    return db.transaction(async (tx) => {
      const values = await readItem(tx, request.body);
      const [old] = await tx
        .select()
        .from(catalogueItems)
        .where(eq(catalogueItems.id, id))
        .for('update');
      if (!old) throw notFound();
      await tx
        .update(catalogueItems)
        .set({ ...values, updatedAt: sql`now()` })
        .where(eq(catalogueItems.id, id));
      const keys = Object.keys(values) as (keyof typeof values)[];
      await record(tx, staff, {
        action: 'item.update',
        targetType: 'item',
        targetId: id,
        targetName: values.name,
        before: Object.fromEntries(keys.map((key) => [key, old[key]])),
        after: values,
      });
      return { id };
    });
  });

  app.get('/api/admin/categories', async (request, reply) => {
    await requireStaff(request, reply, 'ADMIN');
    return {
      categories: await db
        .select({ slug: categories.slug, name: categories.name })
        .from(categories)
        .orderBy(asc(categories.name)),
    };
  });
  app.post('/api/admin/categories', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    const { name } = parseInput(categoryInputSchema, request.body);
    return db.transaction(async (tx) => {
      const slug = await freeSlug(tx, categories, name);
      const [category] = await tx
        .insert(categories)
        .values({ name, slug })
        .returning({ id: categories.id, slug: categories.slug });
      if (!category) throw new Error('The category was not created');
      await record(tx, staff, {
        action: 'category.create',
        targetType: 'category',
        targetId: category.id,
        targetName: name,
      });
      return { slug: category.slug };
    });
  });

  // Announcements

  app.post('/api/admin/announcements', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    const { text, hours } = parseInput(announcementInputSchema, request.body);
    const endsAt = new Date(Date.now() + hours * 3_600_000);
    await db.transaction(async (tx) => {
      // The newest replaces any that are still showing.
      await tx
        .update(announcements)
        .set({ endsAt: sql`now()` })
        .where(gt(announcements.endsAt, sql`now()`));
      const [saved] = await tx.insert(announcements).values({ body: text, endsAt }).returning();
      await record(tx, staff, {
        action: 'announcement.publish',
        targetType: 'announcement',
        targetId: saved?.id ?? '',
        targetName: text,
        after: { endsAt },
      });
    });
    return { ok: true };
  });
  app.post('/api/admin/announcements/:id/end', async (request, reply) => {
    const staff = await requireStaff(request, reply, 'ADMIN');
    const { id } = parseInput(idParams, request.params);
    await db.transaction(async (tx) => {
      const [ended] = await tx
        .update(announcements)
        .set({ endsAt: sql`now()` })
        .where(and(eq(announcements.id, id), gt(announcements.endsAt, sql`now()`)))
        .returning();
      if (!ended) throw notFound();
      await record(tx, staff, {
        action: 'announcement.end',
        targetType: 'announcement',
        targetId: id,
        targetName: ended.body,
      });
    });
    return { ok: true };
  });

  app.get('/api/admin/log', async (request, reply) => {
    await requireStaff(request, reply, 'ADMIN');
    const { page } = parseInput(pageQuerySchema, request.query);
    return paged(logQuery(undefined), page, db.select({ n: count() }).from(auditLog));
  });
}
