import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { grantRuntimeAccess, runMigrations, seedDemoCatalogue } from '@auction/database';
import {
  auctionConfigSchema,
  type BidReply,
  type JoinChannelReply,
  type RoomEvent,
  roomEventTypes,
  type RoomView,
} from '@auction/shared';
import { sql } from 'drizzle-orm';
import { io, type Socket } from 'socket.io-client';
import { createTestDatabase } from '../integration/test-database.ts';
import { findProblems } from './check.ts';

/*
 * Plays many whole auctions at once against the real server, in its own process and on a throwaway
 * database, then checks the saved records for mistakes. Only ever run it on your own computer.
 */
const { values } = parseArgs({
  options: {
    rooms: { type: 'string', default: '50' },
    players: { type: 'string', default: '4' },
    items: { type: 'string', default: '3' },
    timer: { type: 'string', default: '10' },
    /** Kills the server without warning in the middle, then starts it again. */
    crash: { type: 'boolean', default: false },
  },
});
const ROOMS = Number(values.rooms);
const PLAYERS = Number(values.players);
const PORT = 4_900;
const URL = `http://127.0.0.1:${PORT}`;
const ORIGIN = 'http://localhost:3000';
const TARGET = { bidMs: 500, reconnectMs: 5_000 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const between = (min: number, max: number) => min + Math.random() * (max - min);

const { url, database, destroy } = await createTestDatabase();
await runMigrations(database);
await seedDemoCatalogue(database);
// The server gets the same limited database user that production should use.
const user = `auction_load_${randomBytes(4).toString('hex')}`;
const password = randomBytes(16).toString('hex');
await database.db.execute(
  sql.raw(`create role ${user} login password '${password}' connection limit 50`),
);
await grantRuntimeAccess(database, user);
const serverUrl = new globalThis.URL(url);
serverUrl.username = user;
serverUrl.password = password;

// The same after a restart, or every player would be signed out.
const secret = randomBytes(32).toString('hex');
let server: ChildProcess | undefined;
const serverUsage = { cpuMs: 0, peakMb: 0 };
async function startServer() {
  server = spawn(process.execPath, ['apps/server/src/index.ts'], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      PATH: process.env['PATH'],
      NODE_ENV: 'test',
      APP_URL: ORIGIN,
      PORT: String(PORT),
      LOG_LEVEL: 'warn',
      DATABASE_URL: serverUrl.href,
      // Gives every player their own address, so that they do not share one rate limit.
      TRUSTED_PROXY_HOPS: '1',
      AUTH_SECRET: secret,
    },
  });
  for (let n = 0; n < 100; n++) {
    if (
      await fetch(`${URL}/api/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await sleep(100);
  }
  throw new Error('The server did not start.');
}

/** Linux only. Elsewhere the summary leaves these figures out. */
async function measureServer() {
  try {
    const stat = await readFile(`/proc/${server?.pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    serverUsage.cpuMs = (Number(fields[11]) + Number(fields[12])) * 10;
    serverUsage.peakMb = Math.max(serverUsage.peakMb, (Number(fields[21]) * 4) / 1024);
  } catch {
    // Not available here, or the server is restarting.
  }
}

const times = {
  bid: [] as number[],
  http: [] as number[],
  broadcast: [] as number[],
  chat: [] as number[],
  reconnect: [] as number[],
  closing: [] as number[],
};
const answers = new Map<string, number>();
const accepted: { bidId: string; userId: string; amount: number }[] = [];
const faults: string[] = [];
const count = (code: string) => answers.set(code, (answers.get(code) ?? 0) + 1);

let nextAddress = 0;
class Player {
  id = '';
  cookie = '';
  address = `10.${(++nextAddress >> 16) & 255}.${(nextAddress >> 8) & 255}.${nextAddress & 255}`;
  socket: Socket | undefined;
  room: RoomView | undefined;
  droppedAt: number | null = null;
  timer: NodeJS.Timeout | undefined;

  async send(method: 'GET' | 'POST', path: string, body?: object) {
    const sent = performance.now();
    const response = await fetch(URL + path, {
      method,
      headers: {
        origin: ORIGIN,
        cookie: this.cookie,
        'x-forwarded-for': this.address,
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const answer = await response.json();
    if (!path.startsWith('/api/auth')) times.http.push(performance.now() - sent);
    if (!response.ok)
      throw new Error(`${method} ${path}: ${response.status} ${answer.error?.code}`);
    const cookies = response.headers.getSetCookie();
    if (cookies.length > 0) this.cookie = cookies.map((c) => c.split(';')[0]).join('; ');
    return answer;
  }

  async signUp() {
    const username = `load_${randomBytes(6).toString('hex')}`;
    await this.send('POST', '/api/auth/sign-up', {
      username,
      email: `${username}@example.com`,
      password: randomBytes(12).toString('hex'),
    });
    this.id = (await this.send('GET', '/api/me')).id;
  }

  /** Follows the room as the web app does, and bids if `plays`. */
  connect(roomId: string, plays: boolean) {
    const socket = io(URL, {
      path: '/api/live-socket',
      transports: ['websocket'],
      forceNew: true,
      reconnectionDelayMax: 3_000,
      extraHeaders: { origin: ORIGIN, cookie: this.cookie, 'x-forwarded-for': this.address },
    });
    this.socket = socket;
    const receive = (room: RoomView) => {
      if (this.room && room.sequence <= this.room.sequence) return;
      this.room = room;
      if (plays) this.plan();
    };
    socket.on('disconnect', () => {
      this.droppedAt ??= performance.now();
    });
    for (const type of roomEventTypes) {
      socket.on(type, ({ payload, room }: RoomEvent) => {
        const before = this.room;
        if (before && room.sequence < before.sequence)
          faults.push('An event arrived out of order.');
        // One player per room measures, so that each event counts once.
        if (room.hostUserId === this.id) {
          if (type === 'bid_accepted') {
            const latest = room.match?.item.bids[0];
            if (latest) times.broadcast.push(Date.now() - Date.parse(latest.acceptedAt));
          }
          const onTime = type === 'item_sold' || payload['reason'] === 'time';
          if (onTime && before?.match?.dueAt && before.match.item.status === 'IN_AUCTION') {
            times.closing.push(Date.now() - Date.parse(before.match.dueAt));
          }
        }
        receive(room);
      });
    }
    return new Promise<void>((resolve, reject) => {
      socket.on('connect', () => {
        socket
          .timeout(10_000)
          .emitWithAck('join_room', { roomId })
          .then((reply: JoinChannelReply) => {
            if (!reply.ok) {
              if (this.room?.status !== 'COMPLETED') reject(new Error(reply.message));
              return;
            }
            if (this.droppedAt !== null) times.reconnect.push(performance.now() - this.droppedAt);
            this.droppedAt = null;
            receive(reply.room);
            resolve();
          })
          .catch(() => {
            if (socket.connected) socket.disconnect().connect();
          });
      });
    });
  }

  /** Thinks for a moment, then bids if the item is still open and somebody else leads. */
  plan() {
    clearTimeout(this.timer);
    const match = this.room?.match;
    if (match?.item.status !== 'IN_AUCTION' || match.item.bids[0]?.userId === this.id) return;
    this.timer = setTimeout(() => void this.bid(), between(100, 2_500));
  }

  async bid() {
    const { room, socket } = this;
    const mine = room?.match?.players.find((p) => p.userId === this.id);
    if (!room?.match || !socket?.connected || !mine) return;
    const amount = room.match.item.minimumNextBid + Math.floor(between(0, 4)) * 100;
    if (amount > mine.available) return;
    const request = {
      roomId: room.id,
      matchItemId: room.match.item.id,
      amount,
      clientRequestId: randomUUID(),
    };
    const sent = performance.now();
    try {
      const reply: BidReply = await socket.timeout(5_000).emitWithAck('place_bid', request);
      times.bid.push(performance.now() - sent);
      count(reply.ok ? 'accepted' : reply.code);
      if (reply.ok) accepted.push({ bidId: reply.bidId, userId: this.id, amount });
    } catch {
      count('no answer');
    }
    if (this.room?.sequence === room.sequence) this.plan();
  }

  async say() {
    const sent = performance.now();
    try {
      const text = 'Nobody touch this one';
      await this.socket?.timeout(5_000).emitWithAck('send_chat', { roomId: this.room?.id, text });
      times.chat.push(performance.now() - sent);
    } catch {
      count('chat without an answer');
    }
  }

  /** Loses the connection the way a phone in a tunnel does. The client reconnects by itself. */
  drop() {
    if (this.socket?.connected) this.socket.io.engine.close();
  }
}

/** Runs the work a few at a time. */
async function each<T>(
  list: T[],
  atOnce: number,
  work: (entry: T, index: number) => Promise<void>,
) {
  const queue = list.entries();
  const worker = async () => {
    for (const [index, entry] of queue) await work(entry, index);
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}

const percentile = (list: number[], share: number) =>
  Math.round(list.toSorted((a, b) => a - b)[Math.ceil(list.length * share) - 1] ?? 0);
const describe = (list: number[]) =>
  `${percentile(list, 0.5)} / ${percentile(list, 0.95)} / ${percentile(list, 0.99)} / ${percentile(list, 1)} ms (${list.length})`;

const players = Array.from({ length: ROOMS * PLAYERS }, () => new Player());
const watchers = Array.from({ length: ROOMS }, () => new Player());
const seated = (room: number) => players.slice(room * PLAYERS, (room + 1) * PLAYERS);
let failed = true;
let interrupted = false;
// Still cleans up, as after a normal run.
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => (interrupted = true));
try {
  await startServer();
  await each([...players, ...watchers], 12, (player) => player.signUp());
  console.log(`${players.length} players and ${watchers.length} spectators have signed up.`);

  const config = auctionConfigSchema.parse({
    itemCount: Number(values.items),
    timerSeconds: Number(values.timer),
  });
  await each(watchers, 10, async (watcher, n) => {
    const [host, ...friends] = seated(n);
    if (!host) return;
    const settings = { name: `Load test ${n + 1}`, visibility: 'PRIVATE', config };
    const { id, joinCode: code } = await host.send('POST', '/api/rooms', settings);
    for (const friend of friends) await friend.send('POST', '/api/rooms/join', { code });
    await Promise.all(seated(n).map((player) => player.connect(id, true)));
    for (const f of friends) await f.send('POST', `/api/rooms/${id}/ready`, { ready: true });
    await host.send('POST', `/api/rooms/${id}/start`);
    await watcher.send('POST', '/api/rooms/watch', { code });
    await watcher.connect(id, false);
  });
  console.log(`${ROOMS} auctions are running.`);

  const started = Date.now();
  await measureServer();
  const cpuBefore = serverUsage.cpuMs;
  let crashed = false;
  const isOver = () => watchers.every(({ room }) => room?.status === 'COMPLETED');
  while (!isOver()) {
    if (Date.now() - started > 15 * 60_000) throw new Error('The auctions did not finish.');
    if (interrupted) throw new Error('Stopped early.');
    await sleep(1_000);
    await measureServer();
    for (let n = 0; n < ROOMS; n++) {
      const player = seated(n)[Math.floor(between(0, PLAYERS))];
      if (Math.random() < 0.1) void player?.say();
      if (Math.random() < 0.03) player?.drop();
    }
    if (values.crash && !crashed && Date.now() - started > 20_000) {
      crashed = true;
      server?.kill('SIGKILL');
      await sleep(3_000);
      await startServer();
      console.log('The server was killed and started again.');
    }
  }
  const seconds = (Date.now() - started) / 1000;
  await sleep(500);

  faults.push(...(await findProblems(database, accepted)));
  if (percentile(times.bid, 0.95) > TARGET.bidMs) faults.push('Bids were answered too slowly.');
  // After a crash this includes the time the server was away.
  if (!values.crash && percentile(times.reconnect, 0.95) > TARGET.reconnectMs) {
    faults.push('Reconnecting took too long.');
  }
  console.log(`
${ROOMS} rooms with ${PLAYERS} players each, for ${Math.round(seconds)} seconds
                       median / 95% / 99% / slowest (number)
Bid answered           ${describe(times.bid)}
Bid shown to others    ${describe(times.broadcast)}
Item closed after due  ${describe(times.closing)}
Back after a drop      ${describe(times.reconnect)}
Chat answered          ${describe(times.chat)}
Other requests         ${describe(times.http)}
Bids per second        ${(times.bid.length / seconds).toFixed(1)}
Bid answers            ${[...answers].map(([code, n]) => `${code} ${n}`).join(', ')}
Server                 ${values.crash ? '' : `${Math.round((serverUsage.cpuMs - cpuBefore) / seconds / 10)}% of one processor, `}${Math.round(serverUsage.peakMb)} MB at most
`);
  console.log(faults.length === 0 ? 'No problems found.' : `Problems:\n${faults.join('\n')}`);
  failed = faults.length > 0;
} catch (error) {
  console.error(error);
} finally {
  for (const { socket, timer } of [...players, ...watchers]) {
    clearTimeout(timer);
    socket?.disconnect();
  }
  // Pressing Ctrl+C stops the server too, so it may already be gone.
  if (server?.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
  }
  await database.db.execute(sql.raw(`drop owned by ${user}`));
  await database.db.execute(sql.raw(`drop role ${user}`));
  await destroy();
}
process.exit(failed ? 1 : 0);
