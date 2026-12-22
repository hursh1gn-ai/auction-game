import type { CatalogueItem } from '@auction/shared';
import { Link } from 'react-router';
import { ItemImage } from './ItemImage.tsx';
import { formatCredits } from './ui.tsx';

export function ItemCard({ item }: { item: CatalogueItem }) {
  return (
    <Link
      to={`/catalogue/${item.slug}`}
      className="panel group flex h-full flex-col overflow-hidden transition-colors hover:border-accent-strong"
    >
      <ItemImage item={item} />
      <span className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        <span className="font-display text-xl leading-tight font-bold sm:text-2xl">
          {item.name}
        </span>
        <span className="text-sm text-muted">{item.category.name}</span>
        <span className="mt-auto pt-2 font-semibold text-gold">
          <span className="block text-sm font-normal text-muted">Starts at</span>
          {formatCredits(item.startingPrice)}
        </span>
      </span>
    </Link>
  );
}
