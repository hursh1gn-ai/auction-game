import { catalogueItemSchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { api, ApiError } from '../api.ts';
import { ItemImage } from '../components/ItemImage.tsx';
import { Failure, formatCredits, Loading, PageTitle, textLink } from '../components/ui.tsx';
import { NotFoundPage } from './NotFound.tsx';

const labelFor = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ');

export function ItemPage() {
  const { slug = '' } = useParams();
  const item = useQuery({
    queryKey: ['item', slug],
    queryFn: ({ signal }) =>
      api(`/catalogue/items/${encodeURIComponent(slug)}`, catalogueItemSchema, { signal }),
  });
  if (item.isPending) return <Loading label="Loading item" />;
  if (item.data === undefined) {
    if (item.error instanceof ApiError && item.error.code === 'NOT_FOUND') return <NotFoundPage />;
    return <Failure error={item.error} onRetry={() => void item.refetch()} />;
  }
  const { name, description, category, startingPrice, tags, attributes } = item.data;
  const details = Object.entries(attributes).filter(([, value]) =>
    ['string', 'number'].includes(typeof value),
  );
  return (
    <article className="space-y-6">
      <Link to="/catalogue" className={`${textLink} inline-flex min-h-11 items-center`}>
        Back to the catalogue
      </Link>
      <div className="grid gap-8 lg:grid-cols-2">
        <ItemImage item={item.data} className="rounded-xl border border-line" />
        <div className="space-y-5">
          <PageTitle tab={name}>{name}</PageTitle>
          <p className="text-lg">{description}</p>
          <p>
            <span className="block text-muted">Bidding starts at</span>
            <span className="font-display text-4xl font-bold text-gold">
              {formatCredits(startingPrice)}
            </span>
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t border-line pt-5">
            <dt className="text-muted">Category</dt>
            <dd>
              <Link
                to={`/catalogue?category=${encodeURIComponent(category.slug)}`}
                className={textLink}
              >
                {category.name}
              </Link>
            </dd>
            {details.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-muted">{labelFor(key)}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
          </dl>
          {tags.length > 0 && (
            <ul aria-label="Tags" className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag}>
                  <Link
                    to={`/catalogue?tag=${encodeURIComponent(tag)}`}
                    className="inline-flex min-h-11 items-center rounded-lg border border-field-line px-4 hover:border-accent-strong"
                  >
                    {tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}
