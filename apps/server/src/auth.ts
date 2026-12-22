import { type Database, schema } from '@auction/database';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { username } from 'better-auth/plugins';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from './config.ts';
import type { Mailer } from './mailer.ts';

/** Set by our own code from the connection, and always replaced if a client sends it. */
export const CLIENT_IP_HEADER = 'x-auction-client-ip';

interface AuthOptions {
  config: Config;
  database: Database;
  /** Null when no email can be sent, which turns password reset off. */
  mailer: Mailer | null;
  log: FastifyBaseLogger;
  /** Every session of this person has just ended. */
  onPasswordReset: (userId: string) => void;
}

export function createAuth({
  config,
  database: { db },
  mailer,
  log,
  onPasswordReset,
}: AuthOptions) {
  const { origin } = new URL(config.APP_URL);
  return betterAuth({
    baseURL: origin,
    basePath: '/api/auth',
    secret: config.AUTH_SECRET,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, {
      provider: 'pg',
      transaction: true,
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    user: {
      fields: { name: 'displayName', image: 'avatarKey' },
      additionalFields: { status: { type: 'string', required: false, input: false } },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => onPasswordReset(user.id),
      ...(mailer && {
        sendResetPassword: async ({ user, token }) => {
          // The token follows # so that it never reaches server logs or other sites.
          const link = `${origin}/reset-password#token=${encodeURIComponent(token)}`;
          const text = `Someone asked to reset the password for your auction game account.\n\nChoose a new password within one hour:\n${link}\n\nIf this was not you, ignore this email.`;
          try {
            await mailer.send({ to: user.email, subject: 'Reset your password', text });
          } catch (error) {
            // Answering with an error would reveal that the account exists.
            log.error({ err: error }, 'could not send password reset email');
          }
        },
      }),
    },
    plugins: [username({ minUsernameLength: 3, maxUsernameLength: 20, displayUsername: false })],
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => {
            // Reads through the request's own transaction, which matters during sign-up.
            const user = await context?.context.internalAdapter.findUserById(session.userId);
            if (!user || !('status' in user) || user.status !== 'ACTIVE') {
              throw new APIError('FORBIDDEN', { code: 'ACCOUNT_BLOCKED' });
            }
          },
        },
      },
    },
    rateLimit: {
      enabled: true,
      storage: 'memory',
      window: 60,
      max: 60,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 600, max: 10 },
        '/request-password-reset': { window: 600, max: 5 },
        '/reset-password': { window: 600, max: 10 },
        '/change-password': { window: 600, max: 10 },
      },
    },
    advanced: {
      cookiePrefix: 'auction',
      useSecureCookies: origin.startsWith('https://'),
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    telemetry: { enabled: false },
    logger: {
      level: 'error',
      // Extra arguments can hold query values such as email addresses, so they are left out.
      log: (_level, message) => log.error({ source: 'better-auth' }, message),
    },
  });
}
export type Auth = ReturnType<typeof createAuth>;
