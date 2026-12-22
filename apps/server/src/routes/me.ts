import { type Database, schema } from '@auction/database';
import {
  avatarKeySchema,
  DISPLAY_NAME_COOLDOWN_DAYS,
  type Me,
  settingsSchema,
  updateProfileSchema,
} from '@auction/shared';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { AppError, parseInput } from '../errors.ts';
import type { RequireUser } from '../session.ts';

const { users, userSettings } = schema;
const COOLDOWN_MS = DISPLAY_NAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export function registerMeRoutes(app: FastifyInstance, { db }: Database, requireUser: RequireUser) {
  async function loadMe(userId: string): Promise<Me> {
    const [row] = await db
      .select({ user: users, reducedMotion: userSettings.reducedMotion })
      .from(users)
      .leftJoin(userSettings, eq(userSettings.userId, users.id))
      .where(eq(users.id, userId));
    if (!row) throw new AppError(401, 'NOT_SIGNED_IN', 'Sign in to continue.');
    const { user } = row;
    const lockedUntil = (user.displayNameChangedAt?.getTime() ?? 0) + COOLDOWN_MS;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarKey: avatarKeySchema.catch('star').parse(user.avatarKey),
      email: user.email,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
      displayNameLockedUntil: lockedUntil > Date.now() ? new Date(lockedUntil).toISOString() : null,
      settings: { reducedMotion: row.reducedMotion ?? false },
    };
  }

  app.get('/api/me', async (request, reply) => {
    const userId = await requireUser(request, reply);
    await db
      .update(users)
      .set({ lastSeenAt: sql`now()` })
      .where(and(eq(users.id, userId), lt(users.lastSeenAt, sql`now() - interval '5 minutes'`)));
    return loadMe(userId);
  });

  app.patch('/api/me', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const { displayName, avatarKey } = parseInput(updateProfileSchema, request.body);
    await db.transaction(async (tx) => {
      if (avatarKey) {
        await tx
          .update(users)
          .set({ avatarKey, updatedAt: sql`now()` })
          .where(eq(users.id, userId));
      }
      if (!displayName) return;
      const [current] = await tx
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!current || current.displayName === displayName) return;
      const changed = await tx
        .update(users)
        .set({ displayName, displayNameChangedAt: sql`now()`, updatedAt: sql`now()` })
        .where(
          and(
            eq(users.id, userId),
            or(
              isNull(users.displayNameChangedAt),
              lt(users.displayNameChangedAt, new Date(Date.now() - COOLDOWN_MS)),
            ),
          ),
        )
        .returning({ id: users.id });
      if (changed.length === 0) {
        const message = `You can change your display name once every ${DISPLAY_NAME_COOLDOWN_DAYS} days.`;
        throw new AppError(409, 'DISPLAY_NAME_COOLDOWN', message, { displayName: message });
      }
    });
    return loadMe(userId);
  });

  app.put('/api/me/settings', async (request, reply) => {
    const userId = await requireUser(request, reply);
    const settings = parseInput(settingsSchema, request.body);
    await db
      .insert(userSettings)
      .values({ userId, ...settings })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { ...settings, updatedAt: sql`now()` },
      });
    return loadMe(userId);
  });
}
