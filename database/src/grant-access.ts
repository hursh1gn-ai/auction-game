import { createDatabase } from './client.ts';
import { requireDatabaseUrl } from './env.ts';
import { grantRuntimeAccess } from './runtime-access.ts';

const user = process.argv[2];
if (!user) {
  console.error('Usage: pnpm db:grant <database user that runs the game>');
  process.exit(1);
}
const database = createDatabase(requireDatabaseUrl());
try {
  await grantRuntimeAccess(database, user);
  console.log(`${user} can now run the game.`);
} finally {
  await database.close();
}
