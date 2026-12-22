import { type Database, schema } from '@auction/database';
import { blockInputSchema, reportInputSchema } from '@auction/shared';
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, parseInput } from '../errors.ts';
import { createRateLimiter } from '../rate-limit.ts';
import type { Chat } from '../rooms/chat.ts';
import type { RequireUser } from '../session.ts';

const { announcements, chatMessages, reports, roomMembers, userBlocks, users } = schema;
const roomParams = z.object({ roomId: z.uuid('That is not a room.') });

/** Chat history, blocking, reporting and announcements. */
export function registerSocialRoutes(
  app: FastifyInstance,
  { db }: Database,
  chat: Chat,
  requireUser: RequireUser,
) {
  const limitReports = createRateLimiter(5, 10 * 60_000);
  const limitBlocks = createRateLimiter(60, 60_000);

  app.get('/api/rooms/:roomId/chat', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { roomId } = parseInput(roomParams, request.params);
    return { messages: await chat.history(roomId, userId) };
  });

  const listBlocked = async (userId: string) => ({
    blocked: await db
      .select({ userId: users.id, username: users.username, displayName: users.displayName })
      .from(userBlocks)
      .innerJoin(users, eq(userBlocks.blockedId, users.id))
      .where(eq(userBlocks.blockerId, userId))
      .orderBy(asc(users.username)),
  });
  app.get('/api/me/blocks', async (request, reply) =>
    listBlocked(await requireUser(request, reply)),
  );
  app.post('/api/me/blocks', async (request, reply) => {
    const blockerId = await requireUser(request, reply);
    const { userId: blockedId, blocked } = parseInput(blockInputSchema, request.body);
    limitBlocks(blockerId);
    if (blockedId === blockerId) {
      throw new AppError(400, 'BAD_REQUEST', 'You cannot block yourself.');
    }
    if (blocked) {
      const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, blockedId));
      if (!target) throw new AppError(404, 'NOT_FOUND', 'That player does not exist.');
      await db.insert(userBlocks).values({ blockerId, blockedId }).onConflictDoNothing();
    } else {
      await db
        .delete(userBlocks)
        .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
    }
    return listBlocked(blockerId);
  });

  app.post('/api/reports', async (request, reply) => {
    const reporterId = await requireUser(request, reply);
    const { userId: targetId, ...report } = parseInput(reportInputSchema, request.body);
    limitReports(reporterId);
    // Both must have been in the room, so nobody can report or probe for strangers.
    const together = await db
      .select({ userId: roomMembers.userId })
      .from(roomMembers)
      .where(
        and(
          eq(roomMembers.roomId, report.roomId),
          inArray(roomMembers.userId, [reporterId, targetId]),
        ),
      );
    if (targetId === reporterId || together.length < 2) {
      throw new AppError(404, 'NOT_FOUND', 'You were not in a room with that player.');
    }
    if (report.messageId) {
      const [message] = await db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.id, report.messageId),
            eq(chatMessages.roomId, report.roomId),
            eq(chatMessages.userId, targetId),
          ),
        );
      if (!message) throw new AppError(404, 'NOT_FOUND', 'That message does not exist.');
    }
    await db
      .insert(reports)
      .values({ ...report, reporterId, targetId })
      .onConflictDoNothing();
    return { ok: true };
  });

  app.get('/api/announcement', async (request, reply) => {
    await requireUser(request, reply);
    const [latest] = await db
      .select({ id: announcements.id, text: announcements.body, endsAt: announcements.endsAt })
      .from(announcements)
      .where(gt(announcements.endsAt, new Date()))
      .orderBy(desc(announcements.createdAt))
      .limit(1);
    return { announcement: latest ?? null };
  });
}
