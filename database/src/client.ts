import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export interface DatabaseOptions {
  /** Called when an idle connection drops, for example when PostgreSQL restarts. */
  onIdleError?: (error: Error) => void;
}

export function createDatabase(url: string, options: DatabaseOptions = {}) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    // Small hosts can be slow to connect when several people sign up at once.
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => options.onIdleError?.(error));
  const db = drizzle(pool, { schema });
  return {
    db,
    ping: async () => {
      await db.execute(sql`select 1`);
    },
    close: () => pool.end(),
  };
}
export type Database = ReturnType<typeof createDatabase>;
