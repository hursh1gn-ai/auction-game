import type { Server as HttpServer } from 'node:http';
import type { JoinChannelReply, RoomView } from '@auction/shared';
import type { FastifyBaseLogger } from 'fastify';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type { Auth } from '../auth.ts';
import { AppError } from '../errors.ts';
import type { Change, RoomService } from './service.ts';

const OFFLINE_DELAY_MS = 2_000;
const joinChannelSchema = z.object({ roomId: z.uuid() });
const roomChannel = (roomId: string) => `room:${roomId}`;
const userChannel = (userId: string) => `user:${userId}`;

interface LiveOptions {
  server: HttpServer;
  origin: string;
  auth: Auth;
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

/** The live connection. It only delivers room state; every change to a room uses the HTTP API. */
export function createLive({ server, origin, auth, log }: LiveOptions) {
  const io = new Server(server, {
    path: '/api/live-socket',
    serveClient: false,
    // Browsers always name the page behind a WebSocket, but not behind the polling fallback.
    transports: ['websocket'],
    maxHttpBufferSize: 16 * 1024,
    // Browsers send cookies with live connections from any site, so other sites are refused here.
    allowRequest: (request, done) => done(null, request.headers.origin === origin),
  });
  let stopping = false;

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
    publish(room: RoomView, { type, payload }: Change) {
      const channel = roomChannel(room.id);
      io.to(channel).emit(type, { payload, room });
      if (type === 'room_closed') io.socketsLeave(channel);
      if (type === 'participant_left' && typeof payload['userId'] === 'string') {
        io.in(userChannel(payload['userId'])).socketsLeave(channel);
      }
    },

    /** Browsers with a valid session reconnect by themselves. */
    disconnectUser(userId: string) {
      io.in(userChannel(userId)).disconnectSockets(true);
    },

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
      let resetting: Promise<void> | null = null;
      const presenceReset = () => {
        resetting ??= rooms.markEveryoneDisconnected().catch((error: unknown) => {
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
            await presenceReset();
            await rooms.view(roomId, userId);
            // Joining before the snapshot is read means no change can fall between the two.
            await socket.join(roomChannel(roomId));
            joined.add(roomId);
            await syncPresence(roomId, userId);
            answer({ ok: true, room: await rooms.view(roomId, userId) });
          } catch (error) {
            await socket.leave(roomChannel(roomId));
            if (error instanceof AppError) {
              return answer({ ok: false, code: error.code, message: error.message });
            }
            log.error({ err: error }, 'could not join a room channel');
            answer({ ok: false, code: 'SERVER_BUSY', message: 'The server is busy.' });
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
        presenceReset()
          .then(() => rooms.tidyLobbies())
          .catch((error: unknown) => log.error({ err: error }, 'could not tidy lobbies'))
          .finally(() => {
            tidying = false;
          });
      }, 5_000);
      const recheck = setInterval(() => {
        for (const socket of io.sockets.sockets.values()) {
          findUserId(socket).then(
            (userId) => {
              if (!userId) socket.disconnect(true);
            },
            (error: unknown) => log.error({ err: error }, 'could not re-check a live connection'),
          );
        }
      }, 60_000);
      return async () => {
        stopping = true;
        clearInterval(tidy);
        clearInterval(recheck);
        io.disconnectSockets(true);
        await io.close();
      };
    },
  };
}
export type Live = ReturnType<typeof createLive>;
