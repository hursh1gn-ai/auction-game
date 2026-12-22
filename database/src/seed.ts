import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { seedCatalogue } from './seeding.ts';

/** Changes nothing that is already there, so it is also safe where staff have edited the items. */
const keepExisting = process.argv.includes('--add-missing');
if (process.env['NODE_ENV'] === 'production' && !keepExisting) {
  console.error('Refusing to reset the catalogue when NODE_ENV is production. Use --add-missing.');
  process.exit(1);
}

const database = createDatabase(requireDatabaseUrl());
try {
  const { items } = await seedCatalogue(database, { keepExisting });
  console.log(`${items} companies were ${keepExisting ? 'added' : 'added or reset'}.`);
} finally {
  await database.close();
}
