import { runMigrations, schema, seedCatalogue } from '@auction/database';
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

it('seeds the starter items once, restores edited ones and leaves other items alone', async () => {
  const { database } = context;
  await seedCatalogue(database);
  const categoryId = await anyCategoryId();
  await database.db
    .insert(catalogueItems)
    .values({ slug: 'mine', name: 'Mine', categoryId, startingPrice: 50 });
  await database.db
    .update(catalogueItems)
    .set({ startingPrice: 1 })
    .where(eq(catalogueItems.slug, 'ferrari'));

  const { items } = await seedCatalogue(database);

  const all = await database.db.select().from(catalogueItems);
  expect(all).toHaveLength(items + 1);
  expect(all.find((i) => i.slug === 'ferrari')?.startingPrice).toBe(9500);
  expect(all.find((i) => i.slug === 'mine')).toMatchObject({ startingPrice: 50, status: 'DRAFT' });
});

it('can add missing companies without undoing what staff changed', async () => {
  const { database } = context;
  await seedCatalogue(database);
  const item = (slug: string) => eq(catalogueItems.slug, slug);
  await database.db.update(catalogueItems).set({ status: 'ARCHIVED' }).where(item('toyota'));
  await database.db.delete(catalogueItems).where(item('nvidia'));
  expect(await seedCatalogue(database, { keepExisting: true })).toEqual({ items: 1 });
  const [toyota] = await database.db.select().from(catalogueItems).where(item('toyota'));
  expect(toyota?.status).toBe('ARCHIVED');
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
