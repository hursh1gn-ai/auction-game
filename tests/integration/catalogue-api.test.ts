import { schema, seedCatalogue } from '@auction/database';
import { categoriesSchema } from '@auction/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { starterCompanies } from '../../database/seeds/companies.ts';
import { createTestApp, type TestApp } from './test-app.ts';

let t: TestApp;
let client: ReturnType<TestApp['createClient']>;
beforeAll(async () => {
  t = await createTestApp();
  await seedCatalogue(t.database);
  ({ client } = await t.signUp());
});
afterAll(() => t?.close());

const carCount = async () => {
  const { status, body } = await client.send('GET', '/api/catalogue/categories');
  expect(status).toBe(200);
  return categoriesSchema.parse(body).categories.find((c) => c.slug === 'cars')?.itemCount;
};

it('needs a signed-in user', async () => {
  const { status } = await t.createClient().send('GET', '/api/catalogue/categories');
  expect(status).toBe(401);
});

it('counts only published items', async () => {
  const cars = starterCompanies.filter((c) => c.category === 'cars').length;
  expect(await carCount()).toBe(cars);
  const { catalogueItems } = schema;
  for (const status of ['DRAFT', 'ARCHIVED'] as const) {
    await t.database.db
      .update(catalogueItems)
      .set({ status })
      .where(eq(catalogueItems.slug, 'toyota'));
    expect(await carCount()).toBe(cars - 1);
  }
});

it('gives players no way to list the items', async () => {
  for (const path of ['', '/items/toyota']) {
    expect((await client.send('GET', `/api/catalogue${path}`)).status).toBe(404);
  }
  expect((await client.send('GET', '/api/admin/items')).status).toBe(403);
});
