import { type MatchResults, matchResultsSchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { useMe } from '../useMe.ts';
import { Avatar } from './Avatar.tsx';
import { ItemImage } from './ItemImage.tsx';
import { Failure, formatCredits, formatNumber, Loading, primaryButton } from './ui.tsx';

function PlayerResult({
  player,
  isMe,
}: {
  player: MatchResults['players'][number];
  isMe: boolean;
}) {
  return (
    <section className={`panel space-y-4 p-5 ${isMe ? 'border-gold' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Avatar name={player.avatarKey} className="size-11" />
        <h2 className="min-w-0 flex-1 truncate text-3xl">
          {player.displayName}
          {isMe && <span className="text-muted"> (you)</span>}
        </h2>
        <p className="text-muted">
          Spent <strong className="text-text">{formatNumber(player.spent)}</strong>, kept{' '}
          <strong className="text-text">{formatNumber(player.available)}</strong>
        </p>
      </div>
      {player.purchases.length === 0 ? (
        <p className="text-muted">Bought nothing.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {player.purchases.map(({ id, snapshot, price }) => (
            <li key={id} className="flex items-center gap-3">
              <ItemImage item={snapshot} className="w-20! rounded-lg" />
              <div className="min-w-0">
                <p className="font-semibold">{snapshot.name}</p>
                <p className="text-gold">{formatCredits(price)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Leftovers({ title, items }: { title: string; items: MatchResults['unsold'] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-1 text-muted">{items.map((item) => item.snapshot.name).join(', ')}</p>
    </section>
  );
}

export function Results({ matchId }: { matchId: string }) {
  const me = useMe();
  const results = useQuery({
    queryKey: ['results', matchId],
    queryFn: ({ signal }) => api(`/matches/${matchId}/results`, matchResultsSchema, { signal }),
  });
  if (results.isPending) return <Loading label="Loading the results" />;
  if (results.data === undefined) {
    return <Failure error={results.error} onRetry={() => void results.refetch()} />;
  }
  const { players, unsold, notOffered } = results.data;
  const mineFirst = players.toSorted(
    (a, b) => Number(b.userId === me.id) - Number(a.userId === me.id),
  );
  return (
    <div className="space-y-5">
      <p className="text-lg">The auction is over. Here is who bought what.</p>
      {mineFirst.map((player) => (
        <PlayerResult key={player.userId} player={player} isMe={player.userId === me.id} />
      ))}
      <Leftovers title="Unsold" items={unsold} />
      <Leftovers title="Not offered" items={notOffered} />
      <Link to="/dashboard" className={primaryButton}>
        Go to the home page
      </Link>
    </div>
  );
}
