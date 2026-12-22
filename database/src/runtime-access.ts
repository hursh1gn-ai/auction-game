import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { Database } from './client.ts';
import * as schema from './schema.ts';

/** Records of what happened. The game adds to them and never changes them. */
const permanent: PgTable[] = [
  schema.auditLog,
  schema.bids,
  schema.ledgerEntries,
  schema.marketNews,
  schema.ownerships,
  schema.roomEvents,
  schema.stakePrices,
  schema.stakeSales,
];

/**
 * Lets an existing database user run the game and nothing more: it cannot change the structure of
 * the database, or rewrite bids, credits, sales or the staff log. Run it again after each migration.
 */
export async function grantRuntimeAccess({ db }: Database, user: string) {
  const role = sql.identifier(user);
  await db.transaction(async (tx) => {
    await tx.execute(sql`grant usage on schema public to ${role}`);
    await tx.execute(
      sql`grant select, insert, update, delete on all tables in schema public to ${role}`,
    );
    for (const table of permanent) {
      const name = sql.identifier(getTableConfig(table).name);
      await tx.execute(sql`revoke update, delete on ${name} from ${role}`);
    }
  });
}
