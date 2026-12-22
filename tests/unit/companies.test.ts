import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { starterCategories, starterCompanies } from '../../database/seeds/companies.ts';

it('lists every company once, with a picture and a sensible price', () => {
  expect(starterCategories.length).toBeGreaterThan(5);
  expect(new Set(starterCompanies.map((c) => c.slug)).size).toBe(starterCompanies.length);
  for (const { slug, startingPrice } of starterCompanies) {
    expect(existsSync(`apps/web/public/items/companies/${slug}.svg`), slug).toBe(true);
    expect(startingPrice % 100, slug).toBe(0);
    expect(startingPrice, slug).toBeLessThanOrEqual(10_000);
  }
});
