import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { catalogueItems } from './schema.ts';
import { seedDemoCatalogue } from './seeding.ts';

/** Cannot overwrite anything, so it is also safe where staff have edited the catalogue. */
const onlyIfEmpty = process.argv.includes('--if-empty');
if (process.env['NODE_ENV'] === 'production' && !onlyIfEmpty) {
  console.error('Refusing to add demo data when NODE_ENV is production.');
  process.exit(1);
}

const database = createDatabase(requireDatabaseUrl());
try {
  const [existing] = onlyIfEmpty
    ? await database.db.select({ id: catalogueItems.id }).from(catalogueItems).limit(1)
    : [];
  if (existing) {
    console.log('The catalogue already has items, so nothing was added.');
  } else {
    const { items } = await seedDemoCatalogue(database);
    console.log(`Demo catalogue is ready with ${items} items.`);
  }
} finally {
  await database.close();
}
