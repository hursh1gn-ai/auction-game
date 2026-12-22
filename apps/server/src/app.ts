import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Database } from '@auction/database';
import type { ErrorCode, Health } from '@auction/shared';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';
import { createAuth } from './auth.ts';
import type { Config } from './config.ts';
import { AppError } from './errors.ts';
import type { Mailer } from './mailer.ts';
import { createRateLimiter } from './rate-limit.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerCatalogueRoutes } from './routes/catalogue.ts';
import { registerMeRoutes } from './routes/me.ts';
import { registerRoomRoutes } from './routes/rooms.ts';
import { registerSocialRoutes } from './routes/social.ts';
import { createChat } from './rooms/chat.ts';
import { createLive, type Live } from './rooms/live.ts';
import { createRoomService } from './rooms/service.ts';
import { createRequireSession, type RequireUser } from './session.ts';

const defaultWebRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));

export interface AppOptions {
  config: Config;
  database: Database;
  /** Null when no email can be sent. */
  mailer?: Mailer | null;
  logger?: FastifyServerOptions['logger'];
  /** Folder with the built web app. Skipped when it does not exist, as in development. */
  webRoot?: string;
}

/** PostgreSQL cannot store some characters, such as a zero byte. That is the sender's mistake. */
const isUnstorableText = (error: Error) =>
  error.cause instanceof Error &&
  'code' in error.cause &&
  (error.cause.code === '22021' || error.cause.code === '22P05');

const errorBody = (
  code: ErrorCode,
  message: string,
  requestId: string,
  fields?: Record<string, string>,
) => ({ error: { code, message, requestId, ...(fields && { fields }) } });

export async function buildApp({
  config,
  database,
  mailer = null,
  logger = false,
  webRoot = defaultWebRoot,
}: AppOptions) {
  const app = Fastify({
    logger,
    genReqId: () => randomUUID(),
    trustProxy: (_address, hop) => hop < config.TRUSTED_PROXY_HOPS,
    bodyLimit: 64 * 1024,
    // A sender that trickles its request in cannot hold a connection open for long.
    requestTimeout: 30_000,
  });
  const { origin } = new URL(config.APP_URL);
  const https = origin.startsWith('https://');

  await app.register(helmet, {
    hsts: https,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        // Only correct behind HTTPS. Over plain HTTP it would break every asset request.
        upgradeInsecureRequests: https ? [] : null,
      },
    },
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .status(error.statusCode)
        .send(errorBody(error.code, error.message, request.id, error.fields));
    }
    const status = isUnstorableText(error) ? 400 : (error.statusCode ?? 500);
    if (status >= 400 && status < 500) {
      return reply
        .status(status)
        .send(errorBody('BAD_REQUEST', 'The request could not be processed.', request.id));
    }
    request.log.error({ err: error }, 'request failed');
    return reply
      .status(500)
      .send(errorBody('INTERNAL_ERROR', 'Something went wrong. Please try again.', request.id));
  });

  // High enough for a full room of players behind one home or office address.
  const limitAddress = createRateLimiter(1_200, 60_000, (address) =>
    app.log.warn({ address }, 'too many requests from one address'),
  );
  const healthChecks = ['/api/live', '/api/health'];
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    reply.header('cache-control', 'no-store');
    if (!healthChecks.includes(request.url)) limitAddress(request.ip);
    // Browsers name the page that sent a request, which stops other sites acting for a player.
    if (!['GET', 'HEAD'].includes(request.method) && request.headers.origin !== origin) {
      throw new AppError(403, 'UNKNOWN_ORIGIN', `Open the game at ${origin} and try again.`);
    }
  });

  /** Is the process running? Deliberately ignores the database so an outage does not cause restarts. */
  app.get('/api/live', { logLevel: 'warn' }, () => ({ status: 'ok' }));

  /** Can the app do useful work? */
  app.get('/api/health', { logLevel: 'warn' }, async (request, reply): Promise<Health> => {
    try {
      await database.ping();
      return { status: 'ok', database: 'up' };
    } catch (error) {
      request.log.error({ err: error }, 'database health check failed');
      reply.status(503);
      return { status: 'unavailable', database: 'down' };
    }
  });

  const auth = createAuth({
    config,
    database,
    mailer,
    log: app.log,
    onPasswordReset: (userId) => live.disconnectUser(userId),
  });
  const requireSession = createRequireSession(auth);
  const requireUser: RequireUser = async (request, reply) =>
    (await requireSession(request, reply)).userId;
  const chat = createChat(database);
  const live: Live = createLive({
    server: app.server,
    origin,
    trustedHops: config.TRUSTED_PROXY_HOPS,
    auth,
    chat,
    log: app.log,
  });
  const rooms = createRoomService(database, live.publish);
  registerAuthRoutes(app, auth, live);
  registerMeRoutes(app, database, requireUser);
  registerCatalogueRoutes(app, database, requireUser);
  registerRoomRoutes(app, rooms, requireUser);
  registerSocialRoutes(app, database, chat, requireUser);
  registerAdminRoutes(app, database, rooms, live, requireSession);
  const stopLive = live.start(rooms);
  app.addHook('preClose', stopLive);

  const hasWebApp = existsSync(webRoot);
  if (hasWebApp) await app.register(fastifyStatic, { root: webRoot });

  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url === '/api' || request.url.startsWith('/api/');
    const wantsPage = request.method === 'GET' && request.headers.accept?.includes('text/html');
    // Page addresses are handled in the browser, so they all load the same file.
    if (hasWebApp && !isApi && wantsPage) return reply.sendFile('index.html');
    return reply
      .status(404)
      .send(errorBody('NOT_FOUND', 'That address does not exist.', request.id));
  });

  return app;
}
