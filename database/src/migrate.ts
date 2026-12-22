import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { runMigrations } from './migrations.ts';

const database = createDatabase(requireDatabaseUrl());
try {
  await runMigrations(database);
  console.log('Migrations are up to date.');
} finally {
  await database.close();
}
