import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { schema, seedDemoCatalogue } from '@auction/database';
import { createRoomService } from '@auction/server/rooms';
import {
  type AuditEntry,
  auctionConfigSchema,
  auditLogSchema,
  type ChatMessage,
  overviewSchema,
  type RoomView,
  staffItemsSchema,
  type StaffReport,
  staffReportsSchema,
  staffRoomDetailSchema,
  staffRoomsSchema,
  staffUserDetailSchema,
  staffUsersSchema,
  type UserRole,
} from '@auction/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

const { auditLog, catalogueItems, chatMessages, sessions, users } = schema;
let t: TestApp;
let service: ReturnType<typeof createRoomService>;
beforeAll(async () => {
  t = await createTestApp();
  await seedDemoCatalogue(t.database);
  service = createRoomService(t.database, () => {});
});
afterAll(() => t?.close());

type Player = Awaited<ReturnType<typeof newPlayer>>;
async function newPlayer(role: UserRole = 'PLAYER') {
  const { client, details } = await t.signUp();
  const { id } = (await client.send('GET', '/api/me')).body;
  if (role !== 'PLAYER') await t.database.db.update(users).set({ role }).where(eq(users.id, id));
  return { ...client, client, id: id as string, username: details.username };
}
async function newRoom(config: object = {}, more: object = {}) {
  const [host, friend] = [await newPlayer(), await newPlayer()];
  const room = await service.create(host.id, {
    name: 'Test room',
    visibility: 'PRIVATE',
    config: auctionConfigSchema.parse({ timerSeconds: 300, itemCount: 2, ...config }),
    ...more,
  });
  const code = room.joinCode as string;
  await service.joinByCode(code, friend.id);
  return { id: room.id, code, host, friend };
}
async function start({ id, host, friend }: Awaited<ReturnType<typeof newRoom>>) {
  await service.setReady(id, friend.id, true);
  for (const p of [host, friend]) await service.syncPresence(id, p.id, () => true);
  return service.start(id, host.id);
}
async function enter(player: Player, roomId: string) {
  const socket = await t.openSocket(player.client);
  const chat: ChatMessage[] = [];
  const hidden: string[] = [];
  socket.on('chat_message', (message: ChatMessage) => chat.push(message));
  socket.on('chat_hidden', ({ id }: { id: string }) => hidden.push(id));
  const reply = await socket.emitWithAck('join_room', { roomId });
  const say = (text: string) => socket.emitWithAck('send_chat', { roomId, text });
  return { socket, chat, hidden, reply, say };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
const reason = 'Checked the evidence';
const act = (staff: Player, id: string, body: object) =>
  staff.send('POST', `/api/admin/users/${id}/actions`, { reason, ...body });

describe('spectators', () => {
  it('watch a running match without being able to take part', async () => {
    const room = await newRoom();
    const watcher = await newPlayer();
    const watch = (code = room.code) => watcher.send('POST', '/api/rooms/watch', { code });
    expect((await watch()).body.error.code).toBe('NOT_IN_PROGRESS');
    const { match } = await start(room);
    expect((await watcher.send('GET', `/api/rooms/${room.id}`)).status).toBe(404);
    expect((await watch()).status).toBe(200);

    const { socket, reply, say } = await enter(watcher, room.id);
    expect(reply.room).toMatchObject({ spectatorCount: 1, status: 'IN_PROGRESS' });
    expect(reply.room.participants).toHaveLength(2);
    expect(reply.room.match.players).toHaveLength(2);
    const bid = await socket.emitWithAck('place_bid', {
      roomId: room.id,
      matchItemId: match?.item.id,
      amount: match?.item.minimumNextBid,
      clientRequestId: randomUUID(),
    });
    expect(bid.code).toBe('NOT_IN_ROOM');
    expect((await say('hello')).ok).toBe(false);
    expect((await watcher.send('GET', `/api/rooms/${room.id}/chat`)).status).toBe(404);
    for (const path of ['pause', 'end', 'leave']) {
      const body = path === 'pause' ? { paused: true } : undefined;
      expect((await watcher.send('POST', `/api/rooms/${room.id}/${path}`, body)).status).not.toBe(
        200,
      );
    }

    // Players talk among themselves.
    const player = await enter(room.host, room.id);
    const heard: unknown[] = [];
    socket.on('chat_message', (message) => heard.push(message));
    expect(await player.say('secret plan')).toEqual({ ok: true });
    await vi.waitFor(() => expect(player.chat).toHaveLength(1));
    await settle();
    expect(heard).toEqual([]);

    await service.end(room.id, room.host.id);
    await service.advance(room.id, Date.now() + 301_000);
    await service.closeByStaff(room.id, async () => {});
    const results = `/api/matches/${match?.id}/results`;
    expect((await watcher.send('GET', results)).status).toBe(200);
    expect((await watcher.send('POST', `/api/matches/${match?.id}/rematch`)).status).toBe(404);
    expect((await watcher.send('GET', '/api/me/matches')).body.total).toBe(0);
  });

  it('are refused when the host turned them off, and in private rooms without the code', async () => {
    const closed = await newRoom({ allowSpectators: false }, { visibility: 'PUBLIC' });
    const hidden = await newRoom();
    const open = await newRoom({}, { visibility: 'PUBLIC' });
    for (const room of [closed, hidden, open]) await start(room);
    const watcher = await newPlayer();
    const watch = async ({ id }: { id: string }) => watcher.send('POST', `/api/rooms/${id}/watch`);
    expect((await watch(closed)).body.error.code).toBe('SPECTATORS_OFF');
    expect((await watch(hidden)).body.error.code).toBe('ROOM_NOT_FOUND');
    expect((await watch(open)).status).toBe(200);
    const listed = (await watcher.send('GET', '/api/rooms')).body.rooms as { id: string }[];
    expect(listed.map((r) => r.id)).toContain(open.id);
    expect(listed.map((r) => r.id)).not.toContain(closed.id);
    expect(listed.map((r) => r.id)).not.toContain(hidden.id);
  });
});

describe('chat', () => {
  it('reaches the room, cleans the text and keeps it for people who join later', async () => {
    const room = await newRoom();
    const [a, b] = [await enter(room.host, room.id), await enter(room.friend, room.id)];
    expect(await a.say('  <b>hi</b>\n\u202Ethere ')).toEqual({ ok: true });
    await vi.waitFor(() => expect(b.chat).toHaveLength(1));
    expect(b.chat[0]).toMatchObject({ text: '<b>hi</b> there', displayName: room.host.username });
    expect(await a.say(' \u202E ')).toEqual({ ok: false, message: 'Write a message first.' });
    expect((await a.say('x'.repeat(201))).ok).toBe(false);
    const history = await room.friend.send('GET', `/api/rooms/${room.id}/chat`);
    expect(history.body.messages).toEqual(b.chat);
    const outsider = await newPlayer();
    expect((await outsider.send('GET', `/api/rooms/${room.id}/chat`)).status).toBe(404);
    expect((await (await enter(outsider, room.id)).say('hi')).ok).toBe(false);
  });

  it('limits speed, and obeys the room setting', async () => {
    const room = await newRoom();
    const a = await enter(room.host, room.id);
    const replies = [];
    for (let n = 0; n < 7; n++) replies.push((await a.say(`message ${n}`)).ok);
    expect(replies).toEqual([true, true, true, true, true, false, false]);
    const quiet = await newRoom({ allowChat: false });
    expect(await (await enter(quiet.host, quiet.id)).say('hi')).toMatchObject({
      message: 'Chat is off in this room.',
    });
  });

  it('lets the host mute, and anyone block', async () => {
    const room = await newRoom();
    const [a, b] = [await enter(room.host, room.id), await enter(room.friend, room.id)];
    const mute = (by: Player, muted: boolean) =>
      by.send('POST', `/api/rooms/${room.id}/mute`, { userId: room.friend.id, muted });
    expect((await mute(room.friend, false)).body.error.code).toBe('HOST_ONLY');
    const view = (await mute(room.host, true)).body as RoomView;
    expect(view.participants.map((p) => p.muted)).toEqual([false, true]);
    expect((await b.say('can you hear me')).message).toBe('The host muted you in this room.');
    await mute(room.host, false);

    const block = (blocked: boolean) =>
      room.host.send('POST', '/api/me/blocks', { userId: room.friend.id, blocked });
    expect((await block(true)).body.blocked).toMatchObject([{ userId: room.friend.id }]);
    expect((await b.say('blocked words')).ok).toBe(true);
    await vi.waitFor(() => expect(b.chat).toHaveLength(1));
    await settle();
    expect(a.chat).toEqual([]);
    const history = async () => (await room.host.send('GET', `/api/rooms/${room.id}/chat`)).body;
    expect((await history()).messages).toEqual([]);
    expect((await block(false)).body.blocked).toEqual([]);
    expect((await history()).messages).toHaveLength(1);
    const self = await room.host.send('POST', '/api/me/blocks', {
      userId: room.host.id,
      blocked: true,
    });
    expect(self.status).toBe(400);
  });
});

describe('staff permissions', () => {
  it('keeps players out of every staff address, and moderators out of admin ones', async () => {
    const [player, moderator] = [await newPlayer(), await newPlayer('MODERATOR')];
    const id = randomUUID();
    const moderatorRoutes = [
      ['GET', 'overview'],
      ['GET', 'users'],
      ['GET', `users/${id}`],
      ['POST', `users/${id}/actions`],
      ['GET', 'reports'],
      ['POST', `reports/${id}`],
      ['POST', `messages/${id}/hide`],
      ['GET', 'rooms'],
      ['GET', `rooms/${id}`],
      ['POST', `rooms/${id}/chat`],
    ] as const;
    const adminRoutes = [
      ['POST', `rooms/${id}/close`],
      ['GET', 'items'],
      ['GET', `items/${id}`],
      ['POST', 'items'],
      ['POST', `items/${id}`],
      ['GET', 'categories'],
      ['POST', 'categories'],
      ['POST', 'announcements'],
      ['POST', `announcements/${id}/end`],
      ['GET', 'log'],
    ] as const;
    // Fails when someone adds a staff route without listing it here.
    const source = await readFile('apps/server/src/routes/admin.ts', 'utf8');
    expect(source.match(/\bapp\.(get|post|put|patch|delete|route)\(/g)).toHaveLength(
      moderatorRoutes.length + adminRoutes.length,
    );
    const send = (who: Player, [method, path]: readonly ['GET' | 'POST', string]) =>
      who.send(method, `/api/admin/${path}`, method === 'POST' ? {} : undefined);
    for (const route of [...moderatorRoutes, ...adminRoutes]) {
      expect((await send(player, route)).body.error.code, route[1]).toBe('STAFF_ONLY');
    }
    for (const route of adminRoutes) {
      expect((await send(moderator, route)).body.error.code, route[1]).toBe('STAFF_ONLY');
    }
    for (const route of moderatorRoutes) {
      expect((await send(moderator, route)).body.error?.code, route[1]).not.toBe('STAFF_ONLY');
    }
    expect((await t.createClient().send('GET', '/api/admin/overview')).status).toBe(401);
  });

  it('asks for a recent sign-in', async () => {
    const admin = await newPlayer('ADMIN');
    const overview = () => admin.send('GET', '/api/admin/overview');
    expect(overviewSchema.safeParse((await overview()).body).success).toBe(true);
    await t.database.db
      .update(sessions)
      .set({ createdAt: sql`now() - interval '13 hours'` })
      .where(eq(sessions.userId, admin.id));
    expect((await overview()).body.error.code).toBe('SIGN_IN_AGAIN');
  });

  it('protects staff from each other and from themselves', async () => {
    const [admin, other, moderator, player] = [
      await newPlayer('ADMIN'),
      await newPlayer('ADMIN'),
      await newPlayer('MODERATOR'),
      await newPlayer(),
    ];
    const refused = [
      act(admin, admin.id, { action: 'set-role', role: 'PLAYER' }),
      act(admin, other.id, { action: 'suspend' }),
      act(moderator, admin.id, { action: 'mute', hours: 1 }),
      act(moderator, moderator.id, { action: 'set-role', role: 'ADMIN' }),
      act(moderator, player.id, { action: 'ban' }),
      act(moderator, player.id, { action: 'set-role', role: 'MODERATOR' }),
    ];
    for (const reply of await Promise.all(refused))
      expect(reply.body.error.code).toBe('STAFF_ONLY');
    expect((await act(admin, player.id, { action: 'ban' })).status).toBe(200);
    expect((await act(moderator, player.id, { action: 'restore' })).status).toBe(403);
    expect((await act(moderator, player.id, { action: 'suspend' })).status).toBe(409);
  });
});

describe('staff actions', () => {
  it('suspends at once, needs a reason, and writes it down', async () => {
    const [moderator, player] = [await newPlayer('MODERATOR'), await newPlayer()];
    const socket = await t.openSocket(player.client);
    await new Promise<void>((resolve) => socket.on('connect', resolve));
    const cut = new Promise((resolve) => socket.on('disconnect', resolve));
    const noReason = await act(moderator, player.id, { action: 'suspend', reason: ' ' });
    expect(noReason.body.error.fields.reason).toMatch(/at least 5/);
    expect((await act(moderator, player.id, { action: 'suspend' })).status).toBe(200);
    await cut;
    expect((await player.send('GET', '/api/me')).status).toBe(401);
    const detail = await moderator.send('GET', `/api/admin/users/${player.id}`);
    const { user, log } = staffUserDetailSchema.parse(detail.body);
    expect(user.status).toBe('SUSPENDED');
    expect(log).toMatchObject([
      {
        actor: moderator.username,
        action: 'player.suspend',
        reason,
        before: { status: 'ACTIVE' },
        after: { status: 'SUSPENDED' },
      },
    ]);
    expect(JSON.stringify(detail.body)).not.toContain('@example.com');
  });

  it('takes a report from a message to a decision', async () => {
    const room = await newRoom();
    const [moderator, outsider] = [await newPlayer('MODERATOR'), await newPlayer()];
    const [a, b] = [await enter(room.host, room.id), await enter(room.friend, room.id)];
    await b.say('something awful');
    await vi.waitFor(() => expect(a.chat).toHaveLength(1));
    const messageId = a.chat[0]?.id as string;
    const report = (by: Player, body: object = {}) =>
      by.send('POST', '/api/reports', {
        roomId: room.id,
        userId: room.friend.id,
        messageId,
        reason: 'THREATS',
        ...body,
      });
    expect((await report(outsider)).status).toBe(404);
    expect((await report(room.host, { messageId: randomUUID() })).status).toBe(404);
    expect((await report(room.friend)).status).toBe(404);
    for (let n = 0; n < 2; n++) expect((await report(room.host)).status).toBe(200);

    const list = async (status = 'OPEN') =>
      staffReportsSchema
        .parse((await moderator.send('GET', `/api/admin/reports?status=${status}`)).body)
        .rows.filter((r: StaffReport) => r.roomId === room.id);
    const [open, ...more] = await list();
    expect(more).toEqual([]);
    expect(open).toMatchObject({
      severity: 'HIGH',
      reporter: room.host.username,
      target: { username: room.friend.username },
      message: { text: 'something awful', hidden: false },
    });

    const post = (path: string, body: object) => moderator.send('POST', `/api/admin/${path}`, body);
    expect((await post(`messages/${messageId}/hide`, { reason })).status).toBe(200);
    await vi.waitFor(() => expect(a.hidden).toEqual([messageId]));
    const history = await room.host.send('GET', `/api/rooms/${room.id}/chat`);
    expect(history.body.messages).toEqual([]);
    await act(moderator, room.friend.id, { action: 'mute', hours: 1 });
    expect((await b.say('more')).message).toBe('A moderator has muted you for now.');
    await act(moderator, room.friend.id, { action: 'unmute' });
    expect((await b.say('sorry')).ok).toBe(true);

    const decide = () => post(`reports/${open?.id}`, { status: 'RESOLVED', reason });
    const decisions = await Promise.all([decide(), decide()]);
    expect(decisions.map((d) => d.status).toSorted()).toEqual([200, 409]);
    expect(await list()).toEqual([]);
    expect(await list('RESOLVED')).toMatchObject([{ resolution: reason }]);

    const chat = await post(`rooms/${room.id}/chat`, { reason });
    expect(chat.body.messages.map((m: { hidden: boolean }) => m.hidden)).toEqual([true, false]);
    const [read] = await t.database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, room.id));
    expect(read).toMatchObject({ action: 'room.read-chat', actorId: moderator.id });
  });

  it('inspects rooms, and closes them without touching finished sales', async () => {
    const admin = await newPlayer('ADMIN');
    const room = await newRoom();
    const { match } = await start(room);
    const item = match?.item as { id: string; startingPrice: number };
    const request = { roomId: room.id, matchItemId: item.id, amount: item.startingPrice };
    await service.placeBid(room.host.id, { ...request, clientRequestId: randomUUID() }, Date.now());
    const rooms = staffRoomsSchema.parse((await admin.send('GET', '/api/admin/rooms')).body).rows;
    expect(rooms.find((r) => r.id === room.id)).toMatchObject({ playerCount: 2 });
    const url = `/api/admin/rooms/${room.id}`;
    const { events } = staffRoomDetailSchema.parse((await admin.send('GET', url)).body);
    expect(events.rows[0]?.type).toBe('bid_accepted');
    expect((await admin.send('POST', `${url}/close`, { reason })).status).toBe(200);
    expect((await admin.send('POST', `${url}/close`, { reason })).status).toBe(409);
    const after = await service.view(room.id, room.host.id);
    expect(after.status).toBe('COMPLETED');
    expect(after.match?.players.map((p) => p.available)).toEqual([100_000, 100_000]);
  });

  it('edits the catalogue without reaching a running match', async () => {
    const admin = await newPlayer('ADMIN');
    const room = await newRoom();
    const { match } = await start(room);
    const slug = match?.item.snapshot.slug as string;
    const [row] = await t.database.db
      .select()
      .from(catalogueItems)
      .where(eq(catalogueItems.slug, slug));
    const input = {
      name: 'Changed name',
      description: '',
      categorySlug: match?.item.snapshot.category.slug,
      startingPrice: 5,
      tags: ['One', 'one'],
      status: 'ARCHIVED',
    };
    const post = (path: string, body: object) => admin.send('POST', `/api/admin/${path}`, body);
    expect((await post(`items/${row?.id}`, input)).status).toBe(200);
    expect((await admin.send('GET', `/api/catalogue/items/${slug}`)).status).toBe(404);
    const now = await service.view(room.id, room.host.id);
    expect(now.match?.item.snapshot.name).toBe(row?.name);

    const bad = await post('items', { ...input, startingPrice: 0, categorySlug: 'nope' });
    expect(Object.keys(bad.body.error.fields)).toEqual(['startingPrice']);
    const { slug: categorySlug } = (await post('categories', { name: 'Hats & Coats' })).body;
    expect(categorySlug).toBe('hats-coats');
    const fresh = { ...input, name: 'Top Hat', categorySlug, status: 'PUBLISHED' };
    const made = await Promise.all([post('items', fresh), post('items', fresh)]);
    expect(made.map((m) => m.status)).toEqual([200, 200]);
    const found = await admin.send('GET', '/api/admin/items?search=top hat');
    const slugs = staffItemsSchema.parse(found.body).rows.map((i) => i.slug);
    expect(slugs.toSorted()).toEqual(['top-hat', 'top-hat-2']);
    const { rows } = auditLogSchema.parse((await admin.send('GET', '/api/admin/log')).body);
    const update = rows.find((e: AuditEntry) => e.action === 'item.update');
    expect(update).toMatchObject({ before: { name: row?.name }, after: { name: 'Changed name' } });
  });

  it('shows one announcement at a time, until it ends', async () => {
    const [admin, player] = [await newPlayer('ADMIN'), await newPlayer()];
    const shown = async () => (await player.send('GET', '/api/announcement')).body.announcement;
    const publish = (text: string) =>
      admin.send('POST', '/api/admin/announcements', { text, hours: 2 });
    expect(await shown()).toBeNull();
    await publish('Maintenance tonight');
    await publish('Maintenance cancelled');
    const { id, text } = await shown();
    expect(text).toBe('Maintenance cancelled');
    expect((await admin.send('POST', `/api/admin/announcements/${id}/end`)).status).toBe(200);
    expect(await shown()).toBeNull();
  });

  it('finds players by part of a name, treating symbols as text', async () => {
    const [moderator, player] = [await newPlayer('MODERATOR'), await newPlayer()];
    const find = async (search: string) => {
      const query = new URLSearchParams({ search });
      const reply = await moderator.send('GET', `/api/admin/users?${query}`);
      return staffUsersSchema.parse(reply.body);
    };
    expect((await find(player.username.slice(3).toUpperCase())).rows).toMatchObject([
      { id: player.id },
    ]);
    expect((await find('%')).total).toBe(0);
  });

  it('never lets anyone rewrite the log', async () => {
    const { db } = t.database;
    await db.insert(auditLog).values({
      action: 'test',
      targetType: 'player',
      targetId: 'x',
      targetName: 'x',
      reason: 'x',
    });
    await expect(db.update(auditLog).set({ reason: 'changed' })).rejects.toThrow();
    await expect(db.delete(auditLog)).rejects.toThrow();
    // Chat must be hidden, not erased, while a report points at it.
    expect((await db.select().from(chatMessages)).some((m) => m.hidden)).toBe(true);
  });

  it('makes the first admin from the command line', async () => {
    const player = await newPlayer();
    const { rows } = await t.database.db.execute<{ name: string }>(
      sql`select current_database() as name`,
    );
    const url = new URL(process.env['DATABASE_URL'] as string);
    url.pathname = `/${rows[0]?.name}`;
    const run = (...args: string[]) =>
      promisify(execFile)(process.execPath, ['database/src/set-role.ts', ...args], {
        env: { ...process.env, DATABASE_URL: url.href },
      });
    await run(player.username, 'admin');
    expect((await player.send('GET', '/api/me')).body.role).toBe('ADMIN');
    await expect(run('nobody_here', 'admin')).rejects.toThrow();
    const [entry] = await t.database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.targetId, player.id));
    expect(entry).toMatchObject({ actorId: null, after: { role: 'ADMIN' } });
  });
});
