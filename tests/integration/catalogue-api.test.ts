import { schema, seedDemoCatalogue } from '@auction/database';
import { cataloguePageSchema, categoriesSchema } from '@auction/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

let t: TestApp;
let client: ReturnType<TestApp['createClient']>;
beforeAll(async () => {
  t = await createTestApp();
  await seedDemoCatalogue(t.database);
  ({ client } = await t.signUp());
});
afterAll(() => t?.close());

const browse = async (query = '') => {
  const { status, body } = await client.send('GET', `/api/catalogue?${query}`);
  expect(status).toBe(200);
  return cataloguePageSchema.parse(body);
};

it('needs a signed-in user', async () => {
  const visitor = t.createClient();
  for (const path of ['', '/categories', '/items/demo-tide-crown']) {
    expect((await visitor.send('GET', `/api/catalogue${path}`)).status).toBe(401);
  }
});

it('shows every item exactly once across pages', async () => {
  const first = await browse('pageSize=5');
  expect(first).toMatchObject({ total: 12, pageCount: 3 });
  const rest = await Promise.all([browse('pageSize=5&page=2'), browse('pageSize=5&page=3')]);
  const slugs = [first, ...rest].flatMap((p) => p.items.map((i) => i.slug));
  expect(new Set(slugs).size).toBe(12);
  expect((await browse('page=99')).items).toEqual([]);
});

it('filters by text, category and tag, and sorts by price', async () => {
  expect((await browse('search=TIDE')).items.map((i) => i.slug)).toEqual(['demo-tide-crown']);
  expect((await browse('category=demo-relics')).total).toBe(4);
  expect((await browse('tag=night&category=demo-machines')).total).toBe(2);
  const prices = (await browse('sort=price-high&pageSize=48')).items.map((i) => i.startingPrice);
  expect(prices).toEqual([...prices].sort((a, b) => b - a));
});

it.each(['%', '_', "'; drop table users; --"])('treats %s in a search as plain text', async (s) => {
  expect((await browse(`search=${encodeURIComponent(s)}`)).total).toBe(0);
});

it('hides drafts and archived items everywhere', async () => {
  const { catalogueItems } = schema;
  const hide = (status: 'DRAFT' | 'ARCHIVED' | 'PUBLISHED') =>
    t.database.db
      .update(catalogueItems)
      .set({ status })
      .where(eq(catalogueItems.slug, 'demo-salt-idol'));
  for (const status of ['DRAFT', 'ARCHIVED'] as const) {
    await hide(status);
    expect((await browse()).total).toBe(11);
    expect((await client.send('GET', '/api/catalogue/items/demo-salt-idol')).status).toBe(404);
    const { body } = await client.send('GET', '/api/catalogue/categories');
    const relics = categoriesSchema.parse(body).categories.find((c) => c.slug === 'demo-relics');
    expect(relics?.itemCount).toBe(3);
  }
  await hide('PUBLISHED');
});

it('rejects a bad page or sort', async () => {
  for (const query of ['page=0', 'page=x', 'sort=secret', 'pageSize=5000']) {
    expect((await client.send('GET', `/api/catalogue?${query}`)).status).toBe(400);
  }
});
