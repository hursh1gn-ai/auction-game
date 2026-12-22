import { cataloguePageSchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Avatar } from '../components/Avatar.tsx';
import { ItemCard } from '../components/ItemCard.tsx';
import { Failure, Loading, PageTitle, secondaryButton, textLink } from '../components/ui.tsx';
import { useMe } from '../useMe.ts';

const roomActions = ['Create a room', 'Join with a code', 'Browse public rooms'];

export function DashboardPage() {
  const me = useMe();
  const top = useQuery({
    queryKey: ['catalogue', 'top'],
    queryFn: ({ signal }) =>
      api('/catalogue?sort=price-high&pageSize=4', cataloguePageSchema, { signal }),
  });
  return (
    <div className="space-y-10">
      <div className="flex items-center gap-4">
        <Avatar name={me.avatarKey} className="size-16" />
        <div className="min-w-0">
          <PageTitle tab="Home">
            <span className="break-words">Hello, {me.displayName}</span>
          </PageTitle>
          <p className="text-muted">@{me.username}</p>
        </div>
      </div>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Play</h2>
        <p id="rooms-status" className="text-muted">
          Rooms are not available yet. They are the next part of the game to be built.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {roomActions.map((label) => (
            <button
              key={label}
              type="button"
              disabled
              aria-describedby="rooms-status"
              className={secondaryButton}
            >
              {label}
            </button>
          ))}
        </div>
        <p>
          <Link to="/rules" className={textLink}>
            Read how to play
          </Link>
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-3xl">Highest starting prices</h2>
          <Link to="/catalogue" className={textLink}>
            See the whole catalogue
          </Link>
        </div>
        {top.data ? (
          top.data.items.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {top.data.items.map((item) => (
                <li key={item.id}>
                  <ItemCard item={item} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">The catalogue is empty.</p>
          )
        ) : top.isError ? (
          <Failure error={top.error} onRetry={() => void top.refetch()} />
        ) : (
          <Loading label="Loading items" />
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-3xl">Recent matches</h2>
        <p className="text-muted">
          You have not played a match. Finished matches will appear here.
        </p>
      </section>
    </div>
  );
}
