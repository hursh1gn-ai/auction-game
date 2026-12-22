import { type Database, schema } from '@auction/database';
import { type CatalogueItem, catalogueQuerySchema } from '@auction/shared';
import { and, arrayContains, asc, count, desc, eq, or, type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { AppError, parseInput } from '../errors.ts';
import type { RequireUser } from '../session.ts';

const { catalogueItems: items, categories } = schema;

const columns = {
  id: items.id,
  slug: items.slug,
  name: items.name,
  description: items.description,
  category: { slug: categories.slug, name: categories.name },
  imageKey: items.imageKey,
  startingPrice: items.startingPrice,
  tags: items.tags,
  attributes: items.metadata,
};
type Row = Omit<CatalogueItem, 'imageUrl'> & { imageKey: string | null };

const toItem = ({ imageKey, ...item }: Row): CatalogueItem => ({
  ...item,
  imageUrl: imageKey ? `/items/${imageKey}` : null,
});

const sortOrders = {
  name: asc(items.name),
  'price-low': asc(items.startingPrice),
  'price-high': desc(items.startingPrice),
};

export function registerCatalogueRoutes(
  app: FastifyInstance,
  { db }: Database,
  requireUser: RequireUser,
) {
  app.get('/api/catalogue', async (request, reply) => {
    await requireUser(request, reply);
    const query = parseInput(catalogueQuerySchema, request.query);
    const filters: (SQL | undefined)[] = [eq(items.status, 'PUBLISHED')];
    if (query.search) {
      // position() treats % and _ as ordinary characters, unlike LIKE.
      const contains = (text: SQL) => sql`position(lower(${query.search}) in lower(${text})) > 0`;
      filters.push(
        or(
          contains(sql`${items.name}`),
          contains(sql`${items.description}`),
          contains(sql`array_to_string(${items.tags}, ' ')`),
        ),
      );
    }
    if (query.category) filters.push(eq(categories.slug, query.category));
    if (query.tag) filters.push(arrayContains(items.tags, [query.tag]));
    const where = and(...filters);

    const [rows, totals] = await Promise.all([
      db
        .select(columns)
        .from(items)
        .innerJoin(categories, eq(items.categoryId, categories.id))
        .where(where)
        .orderBy(sortOrders[query.sort], asc(items.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      db
        .select({ total: count() })
        .from(items)
        .innerJoin(categories, eq(items.categoryId, categories.id))
        .where(where),
    ]);
    const total = totals[0]?.total ?? 0;
    return {
      items: rows.map(toItem),
      page: query.page,
      pageCount: Math.max(1, Math.ceil(total / query.pageSize)),
      total,
    };
  });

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

  app.get<{ Params: { slug: string } }>('/api/catalogue/items/:slug', async (request, reply) => {
    await requireUser(request, reply);
    const [row] = await db
      .select(columns)
      .from(items)
      .innerJoin(categories, eq(items.categoryId, categories.id))
      .where(and(eq(items.slug, request.params.slug), eq(items.status, 'PUBLISHED')));
    if (!row) throw new AppError(404, 'NOT_FOUND', 'That item is not in the catalogue.');
    return toItem(row);
  });
}
