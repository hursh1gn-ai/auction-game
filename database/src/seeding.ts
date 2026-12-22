import { sql } from 'drizzle-orm';
import { demoCategories, demoItems } from '../seeds/demo-catalogue.ts';
import type { Database } from './client.ts';
import { catalogueItems, categories } from './schema.ts';

/** Adds the demo catalogue, or resets demo items to their original values. Other items are untouched. */
export async function seedDemoCatalogue({ db }: Database) {
  return db.transaction(async (tx) => {
    const saved = await tx
      .insert(categories)
      .values(demoCategories)
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: categories.id, slug: categories.slug });
    const idBySlug = new Map(saved.map((c) => [c.slug, c.id]));

    const values = demoItems.map(({ category, tags, ...item }) => {
      const categoryId = idBySlug.get(category);
      if (!categoryId) throw new Error(`Demo item ${item.slug} has unknown category ${category}`);
      return {
        ...item,
        categoryId,
        imageKey: item.slug.replace(/^demo-(.*)$/, 'demo/$1.svg'),
        tags: ['demo', ...tags],
        status: 'PUBLISHED' as const,
      };
    });
    await tx
      .insert(catalogueItems)
      .values(values)
      .onConflictDoUpdate({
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
      });
    return { items: values.length };
  });
}
