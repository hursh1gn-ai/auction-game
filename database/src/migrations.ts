import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './client.ts';

const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/** Applies every migration that has not run yet. Safe to run again. */
export async function runMigrations({ db }: Database) {
  await migrate(db, { migrationsFolder });
}
