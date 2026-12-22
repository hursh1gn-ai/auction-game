import { readFileSync } from 'node:fs';

export interface Company {
  slug: string;
  category: string;
  name: string;
  description: string;
  startingPrice: number;
  country: string;
}

/** Lowercase letters, digits and dashes, such as "at-and-t". */
export const slugOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f']/g, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function parse(text: string) {
  const categories: { slug: string; name: string; description: string }[] = [];
  const companies: Company[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [first = '', ...rest] = line.split(' | ');
    const heading = /^\[(.+)\] (.+)$/.exec(first);
    if (heading?.[1] && heading[2]) {
      categories.push({ slug: heading[1], name: heading[2], description: rest[0] ?? '' });
      continue;
    }
    const [country, price, description] = rest;
    const category = categories.at(-1)?.slug;
    if (!category || !country || !Number(price) || !description) {
      throw new Error(`Cannot read this line of companies.txt: ${line}`);
    }
    companies.push({
      slug: slugOf(first),
      category,
      name: first,
      description,
      startingPrice: Number(price),
      country,
    });
  }
  return { categories, companies };
}

/** Real companies. The list is a plain text file, so it is easy to extend. */
export const { categories: starterCategories, companies: starterCompanies } = parse(
  readFileSync(new URL('companies.txt', import.meta.url), 'utf8'),
);
