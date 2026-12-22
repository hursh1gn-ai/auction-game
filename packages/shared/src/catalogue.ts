import { z } from 'zod';

export const catalogueItemSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.object({ slug: z.string(), name: z.string() }),
  /** Null means show the placeholder. */
  imageUrl: z.string().nullable(),
  startingPrice: z.int(),
  tags: z.array(z.string()),
  attributes: z.record(z.string(), z.unknown()),
});
export type CatalogueItem = z.infer<typeof catalogueItemSchema>;

export const categoriesSchema = z.object({
  categories: z.array(z.object({ slug: z.string(), name: z.string(), itemCount: z.int() })),
});
