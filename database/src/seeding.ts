import { sql } from 'drizzle-orm';
import { starterCategories, starterCompanies } from '../seeds/companies.ts';
import type { Database } from './client.ts';
import { catalogueItems, categories } from './schema.ts';

/**
 * Adds the starter companies. Ones that are already there return to their original values, unless
 * `keepExisting` is set, which is safe where staff have edited them. Other items are untouched.
 */
export async function seedCatalogue({ db }: Database, { keepExisting = false } = {}) {
  return db.transaction(async (tx) => {
    const newCategories = tx.insert(categories).values(starterCategories);
    await (keepExisting
      ? newCategories.onConflictDoNothing({ target: categories.slug })
      : newCategories.onConflictDoUpdate({
          target: categories.slug,
          set: {
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            updatedAt: sql`now()`,
          },
        }));
    const saved = await tx.select({ id: categories.id, slug: categories.slug }).from(categories);
    const idBySlug = new Map(saved.map((c) => [c.slug, c.id]));

    const values = starterCompanies.map(({ category, country, ...company }) => {
      const categoryId = idBySlug.get(category);
      if (!categoryId) throw new Error(`${company.name} has unknown category ${category}`);
      return {
        ...company,
        categoryId,
        imageKey: `companies/${company.slug}.svg`,
        tags: [country.toLowerCase()],
        metadata: { country },
        status: 'PUBLISHED' as const,
      };
    });
    const newItems = tx.insert(catalogueItems).values(values);
    const written = await (
      keepExisting
        ? newItems.onConflictDoNothing({ target: catalogueItems.slug })
        : newItems.onConflictDoUpdate({
            target: catalogueItems.slug,
            set: {
              name: sql`excluded.name`,
              description: sql`excluded.description`,
              categoryId: sql`excluded.category_id`,
              imageKey: sql`excluded.image_key`,
              startingPrice: sql`excluded.starting_price`,
              tags: sql`excluded.tags`,
              metadata: sql`excluded.metadata`,
              status: sql`excluded.status`,
              updatedAt: sql`now()`,
            },
          })
    ).returning({ id: catalogueItems.id });
    return { items: written.length };
  });
}
