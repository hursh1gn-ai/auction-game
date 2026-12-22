import { randomBytes } from 'node:crypto';
import { createDatabase } from '@auction/database';
import pg from 'pg';

/** Creates an empty throwaway database on the server in DATABASE_URL. Never touches existing data. */
export async function createTestDatabase() {
  const adminUrl = process.env['DATABASE_URL'];
  if (!adminUrl) throw new Error('Set DATABASE_URL to run the integration tests. See the README.');
  const name = `auction_test_${randomBytes(6).toString('hex')}`;
  const runAsAdmin = async (statement: string) => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    try {
      await client.query(statement);
    } finally {
      await client.end();
    }
  };
  await runAsAdmin(`create database ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const database = createDatabase(url.href);
  return {
    url: url.href,
    database,
    destroy: async () => {
      await database.close();
      await runAsAdmin(`drop database ${name} with (force)`);
    },
  };
}
