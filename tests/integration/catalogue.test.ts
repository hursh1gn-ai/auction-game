import { runMigrations, schema, seedDemoCatalogue } from '@auction/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase } from './test-database.ts';

const { catalogueItems, categories } = schema;
let context: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  context = await createTestDatabase();
  await runMigrations(context.database);
});
afterAll(() => context?.destroy());

async function anyCategoryId() {
  const [category] = await context.database.db
    .select({ id: categories.id })
    .from(categories)
    .limit(1);
  if (!category) throw new Error('No categories were seeded');
  return category.id;
}

it('can run migrations again without changing anything', async () => {
  await expect(runMigrations(context.database)).resolves.toBeUndefined();
});

it('seeds demo items once, restores edited ones and leaves other items alone', async () => {
  const { database } = context;
  await seedDemoCatalogue(database);
  const categoryId = await anyCategoryId();
  await database.db
    .insert(catalogueItems)
    .values({ slug: 'mine', name: 'Mine', categoryId, startingPrice: 50 });
  await database.db
    .update(catalogueItems)
    .set({ startingPrice: 1 })
    .where(eq(catalogueItems.slug, 'demo-tide-crown'));

  const { items } = await seedDemoCatalogue(database);

  const all = await database.db.select().from(catalogueItems);
  expect(all).toHaveLength(items + 1);
  expect(all.find((i) => i.slug === 'demo-tide-crown')?.startingPrice).toBe(8000);
  expect(all.find((i) => i.slug === 'mine')).toMatchObject({ startingPrice: 50, status: 'DRAFT' });
  expect(all.filter((i) => i.slug !== 'mine').every((i) => i.tags.includes('demo'))).toBe(true);
});

it.each([0, -100, 1_000_000_001])('refuses a starting price of %i', async (startingPrice) => {
  const { db } = context.database;
  const categoryId = await anyCategoryId();
  await expect(
    db.insert(catalogueItems).values({
      slug: `bad-${startingPrice}`,
      name: 'Bad',
      categoryId,
      startingPrice,
    }),
  ).rejects.toMatchObject({ cause: { constraint: 'catalogue_items_starting_price_range' } });
});
