import { z } from 'zod';

export const catalogueSorts = ['name', 'price-low', 'price-high'] as const;

/** Address-bar values are always text, so numbers are converted here. */
export const catalogueQuerySchema = z.object({
  search: z.string().trim().max(60).default(''),
  category: z.string().max(60).optional(),
  tag: z.string().max(30).optional(),
  sort: z.enum(catalogueSorts).default('name'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(8),
});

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

export const cataloguePageSchema = z.object({
  items: z.array(catalogueItemSchema),
  page: z.int(),
  pageCount: z.int(),
  total: z.int(),
});

export const categoriesSchema = z.object({
  categories: z.array(z.object({ slug: z.string(), name: z.string(), itemCount: z.int() })),
});
