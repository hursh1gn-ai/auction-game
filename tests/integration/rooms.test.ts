import { schema, seedDemoCatalogue } from '@auction/database';
import {
  auctionConfigSchema,
  type JoinChannelReply,
  type RoomEvent,
  type RoomView,
  roomEventTypes,
  startBlockers,
} from '@auction/shared';
import { createRoomService, GRACE } from '@auction/server/rooms';
import { and, asc, eq } from 'drizzle-orm';
import type { Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

const { roomEvents, roomMembers, rooms, users } = schema;
let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
  await seedDemoCatalogue(t.database);
});
afterAll(() => t?.close());

type Player = Awaited<ReturnType<typeof newPlayer>>;
async function newPlayer() {
  const { client, details } = await t.signUp();
  const { id } = (await client.send('GET', '/api/me')).body;
  return { ...client, client, id: id as string, username: details.username };
}
const settings = (config: object = {}, more: object = {}) => ({
  name: 'Friday night',
  visibility: 'PRIVATE',
  config: auctionConfigSchema.parse(config),
  ...more,
});
async function newRoom(host: Player, config: object = {}, more: object = {}) {
  const { status, body } = await host.send('POST', '/api/rooms', settings(config, more));
  expect(status).toBe(200);
  return body as RoomView & { joinCode: string };
}
const join = (player: Player, code: string) => player.send('POST', '/api/rooms/join', { code });

async function watch(player: Player, roomId: string) {
  const socket = await t.openSocket(player.client);
  const events: (RoomEvent & { type: string })[] = [];
  for (const type of roomEventTypes) {
    socket.on(type, (event: RoomEvent) => events.push({ ...event, type }));
  }
  const reply = (await socket.emitWithAck('join_room', { roomId })) as JoinChannelReply;
  return { socket, events, reply };
}
const seen = (watcher: { events: { type: string }[] }, type: string) =>
  vi.waitFor(() => {
    const event = watcher.events.findLast((e) => e.type === type);
    if (!event) throw new Error(`No ${type} yet`);
    return event as RoomEvent & { type: string };
  });
const failure = (socket: Socket) =>
  new Promise<string>((resolve) => socket.on('connect_error', (e) => resolve(e.message)));

describe('creating and joining', () => {
  it('creates a private room with an unguessable code that friends can type loosely', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    expect(room.joinCode).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    expect(room).toMatchObject({ status: 'WAITING', hostUserId: host.id });
    const typed = ` ${room.joinCode.slice(0, 4).toLowerCase()}-${room.joinCode.slice(4)} `;
    const preview = await friend.send('POST', '/api/rooms/preview', { code: typed });
    expect(preview.body).toMatchObject({ participantCount: 1, closedTo: null });
    expect(JSON.stringify(preview.body)).not.toContain(room.joinCode);
    const joined = await join(friend, typed);
    expect(joined.body.participants.map((p: { userId: string }) => p.userId)).toEqual([
      host.id,
      friend.id,
    ]);
  });

  it.each([
    [{ config: { startingBudget: -5 } }, 'config.startingBudget'],
    [{ config: { itemCount: 13 } }, 'config.itemCount'],
    [{ config: { itemCount: 5, categorySlug: 'demo-relics' } }, 'config.itemCount'],
    [{ name: ' a ' }, 'name'],
  ])('refuses %j and names the field', async (change, field) => {
    const host = await newPlayer();
    const { config, ...more } = change as { config?: object };
    const input = { ...settings(), ...more, config: { ...settings().config, ...config } };
    const { status, body } = await host.send('POST', '/api/rooms', input);
    expect(status).toBe(400);
    expect(Object.keys(body.error.fields)).toEqual([field]);
  });

  it('never seats more people than the limit, even when they join at the same moment', async () => {
    const host = await newPlayer();
    const room = await newRoom(host, { maxParticipants: 3 });
    const players = await Promise.all(Array.from({ length: 6 }, newPlayer));
    const results = await Promise.all(players.map((p) => join(p, room.joinCode)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.body.error?.code === 'ROOM_FULL')).toHaveLength(4);
    const view = (await host.send('GET', `/api/rooms/${room.id}`)).body as RoomView;
    expect(view.participants).toHaveLength(3);
    expect(view.sequence).toBe(2);
  });

  it('allows one room at a time, even for simultaneous requests', async () => {
    const [a, b, player] = [await newPlayer(), await newPlayer(), await newPlayer()];
    const [first, second] = [await newRoom(a), await newRoom(b)];
    const results = await Promise.all([
      join(player, first.joinCode),
      join(player, second.joinCode),
      player.send('POST', '/api/rooms', settings()),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.body.error?.code === 'ALREADY_IN_ROOM')).toHaveLength(2);
  });

  it('treats joining twice as joining once', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    const [one, two] = await Promise.all([
      join(friend, room.joinCode),
      join(friend, room.joinCode),
    ]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(two.body.participants).toHaveLength(2);
  });

  it('refuses a match that has started', async () => {
    const [host, late] = [await newPlayer(), await newPlayer()];
    const friend = await newPlayer();
    const room = await newRoom(host);
    await join(friend, room.joinCode);
    await friend.send('POST', `/api/rooms/${room.id}/ready`, { ready: true });
    await Promise.all([watch(host, room.id), watch(friend, room.id)]);
    const refused = await friend.send('POST', `/api/rooms/${room.id}/start`);
    expect(refused.body.error.code).toBe('HOST_ONLY');
    expect((await host.send('POST', `/api/rooms/${room.id}/start`)).status).toBe(200);
    expect((await join(late, room.joinCode)).body.error.code).toBe('ROOM_STARTED');
  });

  it('limits code guessing', async () => {
    const guesser = await newPlayer();
    const guess = () => guesser.send('POST', '/api/rooms/preview', { code: 'ABCDEFGH' });
    for (let n = 0; n < 20; n++) expect((await guess()).status).toBe(404);
    expect((await guess()).status).toBe(429);
  });
});

describe('privacy', () => {
  it('answers outsiders as if a private room did not exist', async () => {
    const [host, outsider] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    const url = `/api/rooms/${room.id}`;
    const attempts = await Promise.all([
      outsider.send('GET', url),
      outsider.send('POST', `${url}/join`),
      outsider.send('POST', `${url}/ready`, { ready: true }),
      outsider.send('PATCH', `${url}/config`, settings()),
      outsider.send('POST', `${url}/close`),
    ]);
    for (const { body } of attempts) expect(body.error.code).toBe('ROOM_NOT_FOUND');
    const missing = await outsider.send('GET', '/api/rooms/00000000-0000-4000-8000-000000000000');
    expect(missing.body.error.message).toBe(attempts[0].body.error.message);
    expect((await watch(outsider, room.id)).reply).toMatchObject({ code: 'ROOM_NOT_FOUND' });
  });

  it('lists public rooms with someone in them, without their codes', async () => {
    const [host, other, friend] = [await newPlayer(), await newPlayer(), await newPlayer()];
    const open = await newRoom(host, {}, { visibility: 'PUBLIC' });
    const hidden = await newRoom(other);
    await watch(other, hidden.id);
    const list = async () =>
      (await friend.send('GET', '/api/rooms')).body.rooms as { id: string }[];
    expect((await list()).map((r) => r.id)).not.toContain(open.id);
    await watch(host, open.id);
    const ids = (await list()).map((r) => r.id);
    expect(ids).toContain(open.id);
    expect(ids).not.toContain(hidden.id);
    expect(JSON.stringify(await list())).not.toContain(open.joinCode);
    expect((await friend.send('POST', `/api/rooms/${open.id}/join`)).status).toBe(200);
  });
});

describe('lobby', () => {
  it('lets only the host change settings, and asks everyone to be ready again', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    await join(friend, room.joinCode);
    const url = `/api/rooms/${room.id}`;
    await friend.send('POST', `${url}/ready`, { ready: true });
    for (const [path, body] of [
      ['ready-check', { open: true }],
      ['remove', { userId: host.id }],
      ['host', { userId: friend.id }],
      ['close', {}],
    ] as const) {
      expect((await friend.send('POST', `${url}/${path}`, body)).body.error.code).toBe('HOST_ONLY');
    }
    const changed = await host.send('PATCH', `${url}/config`, settings({ timerSeconds: 30 }));
    expect(changed.body.config.timerSeconds).toBe(30);
    expect(changed.body.participants.every((p: { ready: boolean }) => !p.ready)).toBe(true);
  });

  it('locks settings during the ready check, and refuses a limit below the people present', async () => {
    const players = await Promise.all([newPlayer(), newPlayer(), newPlayer()]);
    const [host, a, b] = players;
    const room = await newRoom(host);
    await join(a, room.joinCode);
    await join(b, room.joinCode);
    const url = `/api/rooms/${room.id}`;
    const tooFew = await host.send('PATCH', `${url}/config`, settings({ maxParticipants: 2 }));
    expect(tooFew.body.error.fields).toHaveProperty(['config.maxParticipants']);
    await host.send('POST', `${url}/ready-check`, { open: true });
    const locked = await host.send('PATCH', `${url}/config`, settings());
    expect(locked.body.error.code).toBe('ROOM_LOCKED');
  });

  it('removes a player for good', async () => {
    const [host, rude] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    await join(rude, room.joinCode);
    const watcher = await watch(rude, room.id);
    await host.send('POST', `/api/rooms/${room.id}/remove`, { userId: rude.id });
    expect((await seen(watcher, 'participant_left')).payload['reason']).toBe('removed');
    expect((await join(rude, room.joinCode)).body.error.code).toBe('REMOVED_FROM_ROOM');
    const count = watcher.events.length;
    await host.send('POST', `/api/rooms/${room.id}/ready`, { ready: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(watcher.events).toHaveLength(count);
  });

  it('hands the room over when the host leaves, and closes it after the last person', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    await join(friend, room.joinCode);
    await host.send('POST', `/api/rooms/${room.id}/leave`);
    const view = await friend.send('GET', `/api/rooms/${room.id}`);
    expect(view.body.hostUserId).toBe(friend.id);
    await friend.send('POST', `/api/rooms/${room.id}/leave`);
    expect((await join(host, room.joinCode)).body.error.code).toBe('ROOM_NOT_FOUND');
    expect((await friend.send('GET', '/api/rooms/current')).body.room).toBeNull();
    const [row] = await t.database.db.select().from(rooms).where(eq(rooms.id, room.id));
    expect(row).toMatchObject({ status: 'CANCELLED', joinCode: null });
  });

  it('explains what the match is waiting for', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    expect(startBlockers(room)).toEqual([
      'Waiting for 1 more player.',
      expect.stringContaining('Offline'),
    ]);
    await watch(host, room.id);
    await join(friend, room.joinCode);
    await watch(friend, room.id);
    const view = async () => (await host.send('GET', `/api/rooms/${room.id}`)).body as RoomView;
    expect(startBlockers(await view())).toEqual([`Not ready: ${friend.username}.`]);
    await friend.send('POST', `/api/rooms/${room.id}/ready`, { ready: true });
    expect(startBlockers(await view())).toEqual([]);
  });
});

describe('live updates', () => {
  it('sends every member the same numbered changes, and saves each one', async () => {
    const players = await Promise.all([newPlayer(), newPlayer(), newPlayer(), newPlayer()]);
    const [host, ...friends] = players;
    const room = await newRoom(host);
    const watcher = await watch(host, room.id);
    for (const friend of friends) await join(friend, room.joinCode);
    await Promise.all(
      friends.flatMap((f) =>
        [true, false, true].map((ready) =>
          f.send('POST', `/api/rooms/${room.id}/ready`, { ready }),
        ),
      ),
    );
    const final = (await host.send('GET', `/api/rooms/${room.id}`)).body as RoomView;
    await vi.waitFor(() =>
      expect(Math.max(...watcher.events.map((e) => e.room.sequence))).toBe(final.sequence),
    );
    expect(watcher.events.find((e) => e.room.sequence === final.sequence)?.room).toEqual(final);
    const saved = await t.database.db
      .select({ sequence: roomEvents.sequence })
      .from(roomEvents)
      .where(eq(roomEvents.roomId, room.id))
      .orderBy(asc(roomEvents.sequence));
    expect(saved.map((e) => e.sequence)).toEqual(saved.map((_, index) => index + 1));
    expect(saved).toHaveLength(final.sequence);
  });

  it('keeps rooms apart', async () => {
    const [a, b] = [await newPlayer(), await newPlayer()];
    const [roomA, roomB] = [await newRoom(a), await newRoom(b)];
    const watcher = await watch(a, roomA.id);
    await watch(b, roomB.id);
    await b.send('POST', `/api/rooms/${roomB.id}/ready`, { ready: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(watcher.events.every((e) => e.room.id === roomA.id)).toBe(true);
  });

  it('shows someone offline when their last tab closes, and keeps their seat', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    await join(friend, room.joinCode);
    const watcher = await watch(host, room.id);
    const [tab1, tab2] = [await watch(friend, room.id), await watch(friend, room.id)];
    const online = (view: RoomView) => view.participants.find((p) => p.userId === friend.id);
    tab1.socket.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 2_300));
    expect(online((await host.send('GET', `/api/rooms/${room.id}`)).body)?.connected).toBe(true);
    tab2.socket.disconnect();
    await vi.waitFor(
      () => expect(online(watcher.events.at(-1)?.room as RoomView)?.connected).toBe(false),
      { timeout: 4_000 },
    );
    const { reply } = await watch(friend, room.id);
    expect(reply.ok && online(reply.room)?.connected).toBe(true);
  });

  it('refuses connections without a session or from another site', async () => {
    const host = await newPlayer();
    expect(await failure(await t.openSocket(t.createClient()))).toBe('NOT_SIGNED_IN');
    const foreign = await t.openSocket(host.client, { origin: 'https://evil.example' });
    expect(await failure(foreign)).toMatch(/websocket error/);
  });

  it('cuts the live connection on sign-out', async () => {
    const host = await newPlayer();
    const { socket } = await watch(host, (await newRoom(host)).id);
    const closed = new Promise((resolve) => socket.on('disconnect', resolve));
    await host.send('POST', '/api/auth/sign-out');
    await closed;
  });
});

describe('grace periods', () => {
  // A separate service with its own clock, on the same database.
  const tidyAfter = (ms: number) =>
    createRoomService(t.database, () => {}).tidyRooms(new Date(Date.now() + ms));
  const setConnected = (userId: string) =>
    t.database.db
      .update(roomMembers)
      .set({ disconnectedAt: null })
      .where(and(eq(roomMembers.userId, userId), eq(roomMembers.active, true)));

  it('passes the host role to someone present, then frees an absent seat', async () => {
    const [host, friend] = [await newPlayer(), await newPlayer()];
    const room = await newRoom(host);
    await join(friend, room.joinCode);
    await setConnected(friend.id);
    const view = async () => (await friend.send('GET', `/api/rooms/${room.id}`)).body as RoomView;

    await tidyAfter(GRACE.hostMs - 5_000);
    expect((await view()).hostUserId).toBe(host.id);
    await tidyAfter(GRACE.hostMs + 5_000);
    expect(await view()).toMatchObject({ hostUserId: friend.id });
    expect((await view()).participants).toHaveLength(2);
    await tidyAfter(GRACE.seatMs + 5_000);
    expect((await view()).participants.map((p) => p.userId)).toEqual([friend.id]);
    expect((await join(host, room.joinCode)).status).toBe(200);
  });

  it('closes a room that everyone has abandoned', async () => {
    const host = await newPlayer();
    const room = await newRoom(host);
    await tidyAfter(GRACE.seatMs + 5_000);
    expect((await host.send('GET', '/api/rooms/current')).body.room?.id).toBe(room.id);
    await tidyAfter(GRACE.emptyRoomMs + 5_000);
    expect((await host.send('GET', '/api/rooms/current')).body.room).toBeNull();
  });
});

it('blocks a suspended player from the room they are in', async () => {
  const host = await newPlayer();
  const room = await newRoom(host);
  await t.database.db.update(users).set({ status: 'SUSPENDED' }).where(eq(users.id, host.id));
  expect((await host.send('GET', `/api/rooms/${room.id}`)).status).toBe(403);
  expect(await failure(await t.openSocket(host.client))).toBe('NOT_SIGNED_IN');
});
