import {
  joinCodeSchema,
  ledgerQuerySchema,
  pageQuerySchema,
  roomSettingsSchema,
  sellStakeSchema,
} from '@auction/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parseInput } from '../errors.ts';
import { createRateLimiter } from '../rate-limit.ts';
import type { RoomService } from '../rooms/service.ts';
import type { RequireUser } from '../session.ts';

const MINUTE = 60_000;
const codeInput = z.strictObject({ code: joinCodeSchema });
const readyInput = z.strictObject({ ready: z.boolean() });
const openInput = z.strictObject({ open: z.boolean() });
const pausedInput = z.strictObject({ paused: z.boolean() });
const itemInput = z.strictObject({ matchItemId: z.uuid() });
const muteInput = z.strictObject({ userId: z.uuid(), muted: z.boolean() });
const personInput = z.strictObject({ userId: z.uuid() });
const roomParams = z.object({ roomId: z.uuid('That is not a room.') });
const matchParams = z.object({ matchId: z.uuid('That is not a match.') });

export function registerRoomRoutes(
  app: FastifyInstance,
  rooms: RoomService,
  requireUser: RequireUser,
) {
  // Per person, and per address so that extra accounts do not help someone guess codes.
  const limitCodesPerUser = createRateLimiter(20, 10 * MINUTE);
  const limitCodesPerAddress = createRateLimiter(100, 10 * MINUTE);
  const limitCreating = createRateLimiter(10, 10 * MINUTE);
  const limitChanges = createRateLimiter(120, MINUTE);

  const roomId = (request: FastifyRequest) => parseInput(roomParams, request.params).roomId;
  const matchId = (request: FastifyRequest) => parseInput(matchParams, request.params).matchId;
  const limitCodes = (request: FastifyRequest, userId: string) => {
    limitCodesPerUser(userId);
    limitCodesPerAddress(request.ip);
  };

  app.get('/api/rooms', async (request, reply) => {
    await requireUser(request, reply);
    return { rooms: await rooms.listPublic() };
  });
  app.get('/api/rooms/current', async (request, reply) => ({
    room: await rooms.current(await requireUser(request, reply)),
  }));
  app.get('/api/rooms/:roomId', async (request, reply) =>
    rooms.view(roomId(request), await requireUser(request, reply)),
  );

  app.post('/api/rooms', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const settings = parseInput(roomSettingsSchema, request.body);
    limitCreating(userId);
    return rooms.create(userId, settings);
  });
  app.post('/api/rooms/preview', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { code } = parseInput(codeInput, request.body);
    limitCodes(request, userId);
    return rooms.previewByCode(code);
  });
  app.post('/api/rooms/watch', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { code } = parseInput(codeInput, request.body);
    limitCodes(request, userId);
    return rooms.watchByCode(code, userId);
  });
  app.post('/api/rooms/join', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { code } = parseInput(codeInput, request.body);
    limitCodes(request, userId);
    return rooms.joinByCode(code, userId);
  });

  /** Changes to one room. Permission is checked by the service, while the room is locked. */
  const action = <T>(
    method: 'POST' | 'PATCH',
    path: string,
    input: z.ZodType<T> | null,
    run: (roomId: string, userId: string, input: T) => Promise<unknown>,
  ) =>
    app.route({
      method,
      url: `/api/rooms/:roomId/${path}`,
      handler: async (request, reply) => {
        const userId = await requireUser(request, reply);
        limitChanges(userId);
        const id = roomId(request);
        return run(id, userId, input ? parseInput(input, request.body) : (undefined as T));
      },
    });

  action('POST', 'join', null, (id, userId) => rooms.joinPublic(id, userId));
  action('POST', 'leave', null, async (id, userId) => {
    await rooms.leave(id, userId);
    return { ok: true };
  });
  action('POST', 'close', null, async (id, userId) => {
    await rooms.close(id, userId);
    return { ok: true };
  });
  action('POST', 'ready', readyInput, (id, userId, { ready }) => rooms.setReady(id, userId, ready));
  action('PATCH', 'config', roomSettingsSchema, (id, userId, settings) =>
    rooms.updateSettings(id, userId, settings),
  );
  action('POST', 'ready-check', openInput, (id, userId, { open }) =>
    rooms.setReadyCheck(id, userId, open),
  );
  action('POST', 'host', personInput, (id, userId, person) =>
    rooms.transferHost(id, userId, person.userId),
  );
  action('POST', 'remove', personInput, (id, userId, person) =>
    rooms.removeParticipant(id, userId, person.userId),
  );
  action('POST', 'watch', null, (id, userId) => rooms.watchPublic(id, userId));
  action('POST', 'mute', muteInput, (id, userId, input) =>
    rooms.setMuted(id, userId, input.userId, input.muted),
  );
  action('POST', 'start', null, (id, userId) => rooms.start(id, userId));
  action('POST', 'pause', pausedInput, (id, userId, { paused }) =>
    rooms.setPaused(id, userId, paused),
  );
  action('POST', 'skip', itemInput, (id, userId, { matchItemId }) =>
    rooms.skip(id, userId, matchItemId),
  );
  action('POST', 'sell', sellStakeSchema, (id, userId, stake) => rooms.sell(id, userId, stake));
  action('POST', 'end', null, (id, userId) => rooms.end(id, userId));

  app.get('/api/matches/:matchId/results', async (request, reply) => {
    const userId = await requireUser(request, reply);
    return rooms.results(matchId(request), userId);
  });
  app.get('/api/matches/:matchId/bids', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { page } = parseInput(pageQuerySchema, request.query);
    return rooms.bidHistory(matchId(request), userId, page);
  });
  app.get('/api/matches/:matchId/rematch', async (request, reply) => {
    const userId = await requireUser(request, reply);
    return { rematch: await rooms.previewRematch(matchId(request), userId) };
  });
  app.post('/api/matches/:matchId/rematch', async (request, reply) => {
    const userId = await requireUser(request, reply);
    limitCreating(userId);
    return rooms.rematch(matchId(request), userId);
  });
  app.get('/api/me/matches', async (request, reply) => {
    const userId = await requireUser(request, reply);
    return rooms.history(userId, parseInput(pageQuerySchema, request.query).page);
  });
  app.get('/api/me/ledger', async (request, reply) => {
    const userId = await requireUser(request, reply);
    return rooms.ledger(userId, parseInput(ledgerQuerySchema, request.query));
  });
}
