import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import type { Health } from '@auction/shared';
import Fastify, { type FastifyError, type FastifyServerOptions } from 'fastify';

const defaultWebRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));

export interface AppOptions {
  /** Resolves when the database answers, rejects when it does not. */
  pingDatabase: () => Promise<void>;
  logger?: FastifyServerOptions['logger'];
  /** Folder with the built web app. Skipped when it does not exist, as in development. */
  webRoot?: string;
  /** True when players reach the app over HTTPS. */
  https?: boolean;
}

const errorBody = (code: string, message: string, requestId: string) => ({
  error: { code, message, requestId },
});

export async function buildApp({
  pingDatabase,
  logger = false,
  webRoot = defaultWebRoot,
  https = false,
}: AppOptions) {
  const app = Fastify({ logger, genReqId: () => randomUUID() });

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

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode ?? 500;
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

  /** Is the process running? Deliberately ignores the database so an outage does not cause restarts. */
  app.get('/api/live', { logLevel: 'warn' }, () => ({ status: 'ok' }));

  /** Can the app do useful work? */
  app.get('/api/health', { logLevel: 'warn' }, async (request, reply): Promise<Health> => {
    reply.header('cache-control', 'no-store');
    try {
      await pingDatabase();
      return { status: 'ok', database: 'up' };
    } catch (error) {
      request.log.error({ err: error }, 'database health check failed');
      reply.status(503);
      return { status: 'unavailable', database: 'down' };
    }
  });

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
