import { fileURLToPath } from 'node:url';
import { createDatabase } from '@auction/database';
import { buildApp } from './app.ts';
import { type Config, loadConfig } from './config.ts';
import { createOutboxMailer } from './mailer.ts';

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = readConfig();
const database = createDatabase(config.DATABASE_URL, {
  onIdleError: (error) => app.log.error({ err: error }, 'database connection lost'),
});
const app = await buildApp({
  config,
  database,
  // No email service is connected yet, so production has no password reset.
  mailer:
    config.NODE_ENV === 'production'
      ? null
      : createOutboxMailer(fileURLToPath(new URL('../../../.outbox', import.meta.url))),
  logger: {
    level: config.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  },
});

let stopping = false;
async function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  app.log.info({ signal }, 'shutting down');
  // Do not hang forever on a stuck request.
  setTimeout(() => process.exit(1), 10_000).unref();
  await app.close();
  await database.close();
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.fatal({ err: error }, 'could not start');
  await database.close();
  process.exit(1);
}
