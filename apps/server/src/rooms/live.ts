import type { IncomingMessage, Server as HttpServer } from 'node:http';
import {
  type BidReply,
  type ChatReply,
  type JoinChannelReply,
  placeBidSchema,
  sendChatSchema,
  type RoomView,
} from '@auction/shared';
import type { FastifyBaseLogger } from 'fastify';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type { Auth } from '../auth.ts';
import { AppError } from '../errors.ts';
import { addressOf, createRateLimiter } from '../rate-limit.ts';
import type { Chat } from './chat.ts';
import { createMatchClock } from './clock.ts';
import { type Change, rejectBid } from './match.ts';
import type { RoomService } from './service.ts';

const OFFLINE_DELAY_MS = 2_000;
const MAX_TABS = 10;
const joinChannelSchema = z.object({ roomId: z.uuid() });
const roomChannel = (roomId: string) => `room:${roomId}`;
/** Players only. Spectators do not get the chat. */
const chatChannel = (roomId: string) => `chat:${roomId}`;
const userChannel = (userId: string) => `user:${userId}`;

interface LiveOptions {
  server: HttpServer;
  origin: string;
  trustedHops: number;
  auth: Auth;
  chat: Chat;
  log: FastifyBaseLogger;
}

interface SocketData {
  userId: string;
}
type LiveSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

/**
 * The live connection. It delivers room state and takes bids, where speed matters most. Every
 * other change to a room uses the HTTP API.
 */
export function createLive({ server, origin, trustedHops, auth, chat, log }: LiveOptions) {
  const warn = (what: string) => (key: string) => log.warn({ key }, `too many ${what}`);
  const limitConnections = createRateLimiter(300, 60_000, warn('connections from one address'));
  const mayConnect = (request: IncomingMessage) => {
    // Browsers send cookies with live connections from any site, so other sites are refused here.
    if (request.headers.origin !== origin) return false;
    try {
      limitConnections(addressOf(request, trustedHops));
      return true;
    } catch {
      return false;
    }
  };
  const io = new Server(server, {
    path: '/api/live-socket',
    serveClient: false,
    // Browsers always name the page behind a WebSocket, but not behind the polling fallback.
    transports: ['websocket'],
    maxHttpBufferSize: 16 * 1024,
    allowRequest: (request, done) => done(null, mayConnect(request)),
  });
  let stopping = false;
  let clock: ReturnType<typeof createMatchClock> | undefined;
  const limitBids = createRateLimiter(15, 5_000, warn('bids from one player'));
  const limitChat = createRateLimiter(5, 10_000);
  const limitJoins = createRateLimiter(30, 10_000, warn('room requests from one player'));

  async function findUserId(socket: Socket) {
    const session = await auth.api.getSession({
      headers: new Headers({ cookie: socket.handshake.headers.cookie ?? '' }),
    });
    return session?.user.status === 'ACTIVE' ? session.user.id : null;
  }

  io.use((socket, next) => {
    findUserId(socket).then(
      (userId) => {
        if (!userId) return next(new Error('NOT_SIGNED_IN'));
        const tabs = io.sockets.adapter.rooms.get(userChannel(userId))?.size ?? 0;
        if (tabs >= MAX_TABS) return next(new Error('TOO_MANY_TABS'));
        (socket.data as SocketData).userId = userId;
        next();
      },
      (error: unknown) => {
        log.error({ err: error }, 'could not check a live connection');
        next(new Error('SERVER_BUSY'));
      },
    );
  });

  return {
    /** Tells the room about a saved change, then drops people who no longer belong there. */
    publish(room: RoomView, changes: Change[]) {
      const channel = roomChannel(room.id);
      for (const { type, payload } of changes) {
        io.to(channel).emit(type, { payload, room });
        if (type === 'participant_left' && typeof payload['userId'] === 'string') {
          io.in(userChannel(payload['userId'])).socketsLeave([channel, chatChannel(room.id)]);
        }
      }
      if (room.status === 'COMPLETED' || room.status === 'CANCELLED') {
        io.socketsLeave([channel, chatChannel(room.id)]);
      }
      clock?.watch(room);
    },

    /** Browsers with a valid session reconnect by themselves. */
    disconnectUser(userId: string) {
      io.in(userChannel(userId)).disconnectSockets(true);
    },

    /** Takes a message off everyone's screen. */
    hideMessage(roomId: string, messageId: string) {
      io.to(chatChannel(roomId)).emit('chat_hidden', { id: messageId });
    },

    connectionCount: () => io.sockets.sockets.size,

    start(rooms: RoomService) {
      const isConnected = (roomId: string, userId: string) => {
        const members = io.sockets.adapter.rooms.get(roomChannel(roomId)) ?? new Set();
        const own = io.sockets.adapter.rooms.get(userChannel(userId)) ?? new Set();
        return [...own].some((id) => members.has(id));
      };
      const syncPresence = async (roomId: string, userId: string) => {
        if (stopping) return;
        await rooms.syncPresence(roomId, userId, () => isConnected(roomId, userId));
      };

      // After a restart nobody is connected until their browser says so. This waits for the
      // database if it is down, and always finishes before the first person joins a channel.
      // Running matches are picked up right after that.
      const matchClock = createMatchClock((roomId) => rooms.advance(roomId), log);
      clock = matchClock;
      let resetting: Promise<void> | null = null;
      const recovered = () => {
        resetting ??= rooms
          .markEveryoneDisconnected()
          .then(() => rooms.listRunning())
          .then((running) => running.forEach((id) => matchClock.wake(id, rooms.recover)))
          .catch((error: unknown) => {
            resetting = null;
            throw error;
          });
        return resetting;
      };

      io.on('connection', (socket: LiveSocket) => {
        const { userId } = socket.data;
        const joined = new Set<string>();
        void socket.join(userChannel(userId));

        socket.on('join_room', async (input: unknown, reply: unknown) => {
          if (typeof reply !== 'function') return;
          const answer = (result: JoinChannelReply) => void reply(result);
          const request = joinChannelSchema.safeParse(input);
          if (!request.success) {
            return answer({ ok: false, code: 'BAD_REQUEST', message: 'That is not a room.' });
          }
          const { roomId } = request.data;
          try {
            limitJoins(userId);
            await recovered();
            await rooms.view(roomId, userId);
            // Joining before the snapshot is read means no change can fall between the two.
            await socket.join(roomChannel(roomId));
            joined.add(roomId);
            await syncPresence(roomId, userId);
            const room = await rooms.view(roomId, userId);
            if (room.participants.some((p) => p.userId === userId)) {
              await socket.join(chatChannel(roomId));
            }
            answer({ ok: true, room });
          } catch (error) {
            await socket.leave(roomChannel(roomId));
            await socket.leave(chatChannel(roomId));
            if (error instanceof AppError) {
              return answer({ ok: false, code: error.code, message: error.message });
            }
            log.error({ err: error }, 'could not join a room channel');
            answer({ ok: false, code: 'SERVER_BUSY', message: 'The server is busy.' });
          }
        });

        /** Lets the browser work out how far its clock is from the server's. */
        socket.on('server_time', (reply: unknown) => {
          if (typeof reply === 'function') reply(Date.now());
        });

        socket.on('place_bid', async (input: unknown, reply: unknown) => {
          const receivedAt = Date.now();
          if (typeof reply !== 'function') return;
          const answer = (result: BidReply) => void reply(result);
          const request = placeBidSchema.safeParse(input);
          if (!request.success) return answer(rejectBid('BID_TOO_LOW'));
          try {
            limitBids(userId);
          } catch {
            return answer(rejectBid('RATE_LIMITED'));
          }
          try {
            const result = await rooms.placeBid(userId, request.data, receivedAt);
            if (!result.ok) log.info({ userId, code: result.code }, 'bid rejected');
            answer(result);
          } catch (error) {
            log.error({ err: error }, 'could not place a bid');
            answer(rejectBid('SERVER_BUSY'));
          }
        });

        socket.on('send_chat', async (input: unknown, reply: unknown) => {
          if (typeof reply !== 'function') return;
          const answer = (result: ChatReply) => void reply(result);
          const request = sendChatSchema.safeParse(input);
          if (!request.success) {
            const message = request.error.issues[0]?.message ?? 'That cannot be sent.';
            return answer({ ok: false, message });
          }
          const { roomId, text } = request.data;
          try {
            limitChat(userId);
          } catch {
            return answer({ ok: false, message: 'You are writing too quickly. Wait a moment.' });
          }
          try {
            const { message, hiddenFrom } = await chat.send(roomId, userId, text);
            io.to(chatChannel(roomId))
              .except(hiddenFrom.map(userChannel))
              .emit('chat_message', message);
            answer({ ok: true });
          } catch (error) {
            if (error instanceof AppError) return answer({ ok: false, message: error.message });
            log.error({ err: error }, 'could not send a chat message');
            answer({ ok: false, message: 'The server is busy. Your message was not sent.' });
          }
        });

        socket.on('disconnect', () => {
          for (const roomId of joined) {
            // A page reload reconnects within the delay and never shows as offline.
            setTimeout(() => {
              syncPresence(roomId, userId).catch((error: unknown) =>
                log.error({ err: error }, 'could not update online status'),
              );
            }, OFFLINE_DELAY_MS).unref();
          }
        });
      });

      let tidying = false;
      const tidy = setInterval(() => {
        if (tidying) return;
        tidying = true;
        recovered()
          .then(() => rooms.tidyRooms())
          // Catches a match whose last change was saved but never reached the clock.
          .then(() => rooms.listRunning())
          .then((running) => running.forEach((id) => matchClock.wakeIfUnwatched(id)))
          .catch((error: unknown) => log.error({ err: error }, 'could not tidy rooms'))
          .finally(() => {
            tidying = false;
          });
      }, 5_000);
      let rechecking = false;
      /** One at a time, so that checking hundreds of players never holds up a bid. */
      const recheckAll = async () => {
        if (rechecking) return;
        rechecking = true;
        try {
          for (const socket of [...io.sockets.sockets.values()]) {
            if (stopping) return;
            if (socket.connected && !(await findUserId(socket))) socket.disconnect(true);
          }
        } catch (error) {
          log.error({ err: error }, 'could not re-check the live connections');
        } finally {
          rechecking = false;
        }
      };
      const recheck = setInterval(() => void recheckAll(), 60_000);
      return async () => {
        stopping = true;
        matchClock.stop();
        clearInterval(tidy);
        clearInterval(recheck);
        io.disconnectSockets(true);
        await io.close();
      };
    },
  };
}
export type Live = ReturnType<typeof createLive>;
