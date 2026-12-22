import { type Database, schema } from '@auction/database';
import { and, asc, count, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { RequireUser } from '../session.ts';

const { catalogueItems: items, categories } = schema;

/** Hosts choose a category for their room. Only staff can list the items themselves. */
export function registerCatalogueRoutes(
  app: FastifyInstance,
  { db }: Database,
  requireUser: RequireUser,
) {
  app.get('/api/catalogue/categories', async (request, reply) => {
    await requireUser(request, reply);
    const rows = await db
      .select({ slug: categories.slug, name: categories.name, itemCount: count(items.id) })
      .from(categories)
      .innerJoin(items, and(eq(items.categoryId, categories.id), eq(items.status, 'PUBLISHED')))
      .groupBy(categories.id)
      .orderBy(asc(categories.name));
    return { categories: rows };
  });
}
