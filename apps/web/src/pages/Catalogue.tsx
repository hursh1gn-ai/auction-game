import {
  cataloguePageSchema,
  catalogueQuerySchema,
  catalogueSorts,
  categoriesSchema,
} from '@auction/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type FormEvent, useId } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { ItemCard } from '../components/ItemCard.tsx';
import { Failure, Loading, PageTitle, secondaryButton } from '../components/ui.tsx';

const sortLabels: Record<(typeof catalogueSorts)[number], string> = {
  name: 'Name',
  'price-low': 'Lowest price',
  'price-high': 'Highest price',
};
const control = 'min-h-11 w-full rounded-lg border border-field-line bg-ink px-3 text-base';

/** The filters live in the address bar, so Back, reload and shared links all work. */
export function CataloguePage() {
  const id = useId();
  const [params, setParams] = useSearchParams();
  const parsed = catalogueQuerySchema.safeParse(Object.fromEntries(params));
  const query = parsed.success ? parsed.data : catalogueQuerySchema.parse({});

  const change = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setParams(next);
  };

  const request = new URLSearchParams({
    search: query.search,
    sort: query.sort,
    page: String(query.page),
    ...(query.category && { category: query.category }),
    ...(query.tag && { tag: query.tag }),
  }).toString();
  const items = useQuery({
    queryKey: ['catalogue', request],
    queryFn: ({ signal }) => api(`/catalogue?${request}`, cataloguePageSchema, { signal }),
    placeholderData: keepPreviousData,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api('/catalogue/categories', categoriesSchema, { signal }),
  });

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    change({ search: String(new FormData(event.currentTarget).get('search') ?? '').trim() });
  }

  const filtered = Boolean(query.search || query.category || query.tag);
  return (
    <div className="space-y-6">
      <PageTitle tab="Catalogue">Catalogue</PageTitle>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <form role="search" onSubmit={search} className="space-y-1 sm:col-span-2 lg:col-span-1">
          <label htmlFor={`${id}-search`} className="block text-sm font-semibold">
            Search
          </label>
          <div className="flex gap-2">
            <input
              // Resets the box when the search changes from outside, such as with Back.
              key={query.search}
              id={`${id}-search`}
              name="search"
              type="search"
              maxLength={60}
              defaultValue={query.search}
              className={control}
            />
            <button type="submit" className={secondaryButton}>
              Search
            </button>
          </div>
        </form>
        <div className="space-y-1">
          <label htmlFor={`${id}-category`} className="block text-sm font-semibold">
            Category
          </label>
          <select
            id={`${id}-category`}
            value={query.category ?? ''}
            onChange={(event) => change({ category: event.target.value })}
            className={control}
          >
            <option value="">All categories</option>
            {categories.data?.categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name} ({category.itemCount})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-sort`} className="block text-sm font-semibold">
            Sort by
          </label>
          <select
            id={`${id}-sort`}
            value={query.sort}
            onChange={(event) => change({ sort: event.target.value })}
            className={control}
          >
            {catalogueSorts.map((sort) => (
              <option key={sort} value={sort}>
                {sortLabels[sort]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {items.data ? (
        <>
          <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
            <p role="status" className="text-muted">
              {items.data.total === 1 ? '1 item' : `${items.data.total} items`}
              {query.tag && ` tagged “${query.tag}”`}
              {query.search && ` matching “${query.search}”`}
            </p>
            {filtered && (
              <button type="button" className={secondaryButton} onClick={() => setParams({})}>
                Clear filters
              </button>
            )}
          </div>
          {items.data.items.length > 0 ? (
            <ul
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              aria-busy={items.isPlaceholderData}
            >
              {items.data.items.map((item) => (
                <li key={item.id}>
                  <ItemCard item={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel p-8 text-center text-muted">Nothing to show here.</p>
          )}
          {(items.data.pageCount > 1 || query.page > 1) && (
            <nav aria-label="Catalogue pages" className="flex items-center justify-center gap-4">
              <button
                type="button"
                className={secondaryButton}
                disabled={query.page <= 1}
                onClick={() =>
                  change({ page: String(Math.min(query.page - 1, items.data.pageCount)) })
                }
              >
                Previous
              </button>
              <span className="text-muted">
                Page {query.page} of {items.data.pageCount}
              </span>
              <button
                type="button"
                className={secondaryButton}
                disabled={query.page >= items.data.pageCount}
                onClick={() => change({ page: String(query.page + 1) })}
              >
                Next
              </button>
            </nav>
          )}
        </>
      ) : items.isError ? (
        <Failure error={items.error} onRetry={() => void items.refetch()} />
      ) : (
        <Loading label="Loading items" />
      )}
    </div>
  );
}
