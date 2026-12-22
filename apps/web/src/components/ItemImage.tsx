import type { CatalogueItem } from '@auction/shared';
import { useState } from 'react';
import { GavelIcon } from './icons.tsx';

type Pictured = Pick<CatalogueItem, 'name' | 'imageUrl'>;

export function ItemImage({ item, className = '' }: { item: Pictured; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shape = `aspect-[8/7] w-full bg-raised object-cover ${className}`;
  if (!item.imageUrl || item.imageUrl === failedUrl) {
    return (
      <div
        role="img"
        aria-label={`No picture of ${item.name}`}
        className={`${shape} grid place-items-center text-muted`}
      >
        <GavelIcon />
      </div>
    );
  }
  return (
    <img
      src={item.imageUrl}
      alt=""
      loading="lazy"
      onError={() => setFailedUrl(item.imageUrl)}
      className={shape}
    />
  );
}
