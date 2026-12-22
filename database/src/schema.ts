import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

/**
 * Catalogue status only. What happens to an item during a match (in auction, sold, unsold)
 * belongs to the match's own copy of the item, so a sale never changes the catalogue.
 */
export const catalogueStatus = pgEnum('catalogue_status', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  ...timestamps,
});

export const catalogueItems = pgTable(
  'catalogue_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    /** Null means the app shows its placeholder image. */
    imageKey: text('image_key'),
    startingPrice: bigint('starting_price', { mode: 'number' }).notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    status: catalogueStatus('status').notNull().default('DRAFT'),
    ...timestamps,
  },
  (t) => [
    check('catalogue_items_starting_price_range', sql`${t.startingPrice} between 1 and 1000000000`),
    index('catalogue_items_status_category_idx').on(t.status, t.categoryId),
  ],
);
