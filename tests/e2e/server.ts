import { rm, writeFile } from 'node:fs/promises';
import { runMigrations, seedDemoCatalogue } from '@auction/database';
import { buildApp } from '@auction/server/app';
import { loadConfig } from '@auction/server/config';
import { createOutboxMailer } from '@auction/server/mailer';
import { createTestDatabase } from '../integration/test-database.ts';
import { databaseUrlFile, outbox, port, url } from './environment.ts';

/** Runs the real server and built web app on a throwaway database, so tests leave nothing behind. */
const { url: databaseUrl, database, destroy } = await createTestDatabase();
await runMigrations(database);
await seedDemoCatalogue(database);
await writeFile(databaseUrlFile, databaseUrl);
await rm(outbox, { recursive: true, force: true });
const app = await buildApp({
  config: loadConfig({
    APP_URL: url,
    DATABASE_URL: 'postgresql://unused@localhost/unused',
    TRUSTED_PROXY_HOPS: '1',
    AUTH_SECRET: 'browser-test-secret-of-at-least-32-characters',
  }),
  database,
  mailer: createOutboxMailer(outbox),
  logger: { level: 'warn' },
});
await app.listen({ host: '127.0.0.1', port });

process.once('SIGTERM', () => {
  void app
    .close()
    .then(destroy)
    .finally(() => process.exit());
});
