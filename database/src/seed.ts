import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { seedDemoCatalogue } from './seeding.ts';

if (process.env['NODE_ENV'] === 'production') {
  console.error('Refusing to add demo data when NODE_ENV is production.');
  process.exit(1);
}

const database = createDatabase(requireDatabaseUrl());
try {
  const { items } = await seedDemoCatalogue(database);
  console.log(`Demo catalogue is ready with ${items} items.`);
} finally {
  await database.close();
}
