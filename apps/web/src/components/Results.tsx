import {
  bidHistorySchema,
  type MatchResults,
  matchResultsSchema,
  rematchSchema,
  roomViewSchema,
} from '@auction/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.ts';
import { useCopy } from '../useCopy.ts';
import { useMe } from '../useMe.ts';
import { Avatar } from './Avatar.tsx';
import { ItemImage } from './ItemImage.tsx';
import { Pager } from './Pager.tsx';
import { PriceLine, Profit } from './Stakes.tsx';
import {
  Failure,
  formatCredits,
  formatDate,
  formatNumber,
  formatTime,
  Loading,
  messageFor,
  Notice,
  PageTitle,
  primaryButton,
  secondaryButton,
} from './ui.tsx';

function PlayerResult({
  player,
  isMe,
}: {
  player: MatchResults['players'][number];
  isMe: boolean;
}) {
  const { outcome } = player;
  return (
    <section
      className={`panel space-y-4 p-5 ${isMe ? 'border-gold' : ''}`}
      aria-label={player.displayName}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Avatar name={player.avatarKey} className="size-11" />
        <h2 className="flex min-w-0 flex-1 text-xl">
          <span className="truncate">
            {outcome && `${outcome.place}. `}
            {player.displayName}
          </span>
          {isMe && <span className="shrink-0 whitespace-pre text-muted"> (you)</span>}
        </h2>
        <p className="w-full text-muted sm:w-auto">
          Spent <strong className="text-text">{formatNumber(player.spent)}</strong>, kept{' '}
          <strong className="text-text">{formatNumber(player.available - player.earned)}</strong>
        </p>
      </div>
      {outcome && (
        <dl className="grid grid-cols-2 gap-3 border-y border-line py-3 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted">Total</dt>
            <dd className="text-2xl font-bold sm:text-3xl text-gold tabular-nums">
              {formatNumber(outcome.total)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Shares brought in</dt>
            <dd className="text-2xl font-bold sm:text-3xl tabular-nums">
              {formatNumber(outcome.itemValue)}
            </dd>
          </div>
          <div className="max-sm:col-span-2">
            <dt className="text-sm text-muted">Result</dt>
            <dd className="text-2xl font-bold sm:text-3xl tabular-nums">
              <Profit amount={outcome.profit} />
            </dd>
          </div>
        </dl>
      )}
      {player.purchases.length === 0 ? (
        <p className="text-muted">Bought nothing.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {player.purchases.map(({ id, snapshot, price, value, market }) => (
            <li key={id} className="flex items-center gap-3">
              <ItemImage item={snapshot} className="w-20! rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {market && `${market.percent}% of `}
                  {snapshot.name}
                </p>
                <p className="text-gold">
                  {value === null ? formatCredits(price) : `Paid ${formatNumber(price)}`}
                </p>
                {value !== null && (
                  <p className="text-sm">
                    {market?.sale ? 'Sold for' : 'Worth'} {formatNumber(value)}.{' '}
                    <Profit amount={value - price} />
                  </p>
                )}
              </div>
              {market && market.worths.length > 1 && (
                <PriceLine worths={market.worths} paid={price} rounds={market.worths.length - 1} />
              )}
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
      <h2 className="text-lg">{title}</h2>
      <p className="mt-1 text-muted">
        {items
          .map(({ snapshot, value }) =>
            value === null ? snapshot.name : `${snapshot.name} (worth ${formatNumber(value)})`,
          )
          .join(', ')}
      </p>
    </section>
  );
}

function Rematch({ matchId }: { matchId: string }) {
  const navigate = useNavigate();
  const open = useQuery({
    queryKey: ['rematch', matchId],
    queryFn: ({ signal }) => api(`/matches/${matchId}/rematch`, rematchSchema, { signal }),
    refetchInterval: 4_000,
    staleTime: 0,
  });
  const join = useMutation({
    mutationFn: () => api(`/matches/${matchId}/rematch`, roomViewSchema, { method: 'POST' }),
    onSuccess: (room) => navigate(`/rooms/${room.id}`),
    onError: () => void open.refetch(),
  });
  const rematch = open.data?.rematch;
  const waiting = rematch?.participantCount ?? 0;
  return (
    <section className="panel space-y-3 p-5" aria-label="Rematch">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="min-w-0 flex-1 basis-60 font-medium">
          {!rematch
            ? 'Play again with the same settings. The others will see it here.'
            : rematch.closedTo === 'STARTED'
              ? 'The rematch has started.'
              : `${rematch.hostName} opened a rematch. ${waiting} ${waiting === 1 ? 'player is' : 'players are'} there.`}
        </p>
        <button
          type="button"
          className={primaryButton}
          disabled={join.isPending || rematch?.closedTo === 'STARTED'}
          onClick={() => join.mutate()}
        >
          {rematch ? 'Join the rematch' : 'Rematch'}
        </button>
      </div>
      {join.isError && <Notice kind="bad">{messageFor(join.error)}</Notice>}
    </section>
  );
}

function BidLog({ matchId }: { matchId: string }) {
  const [page, setPage] = useState(1);
  const log = useQuery({
    queryKey: ['bids', matchId, page],
    queryFn: ({ signal }) =>
      api(`/matches/${matchId}/bids?page=${page}`, bidHistorySchema, { signal }),
    placeholderData: keepPreviousData,
  });
  if (log.isPending) return <Loading label="Loading the bids" />;
  if (log.data === undefined) {
    return <Failure error={log.error} onRetry={() => void log.refetch()} />;
  }
  if (log.data.total === 0) return <p className="text-muted">Nobody placed a bid.</p>;
  return (
    <div className="space-y-4">
      <ol className="divide-y divide-line">
        {log.data.rows.map((bid) => (
          <li key={bid.id} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="truncate font-medium">{bid.displayName}</p>
              <p className="text-sm text-muted">
                {bid.itemNumber}. {bid.itemName}, {formatTime(bid.acceptedAt)}
              </p>
            </div>
            <p className="font-semibold tabular-nums">{formatNumber(bid.amount)}</p>
          </li>
        ))}
      </ol>
      <Pager label="Bid pages" page={page} pageCount={log.data.pageCount} onChange={setPage} />
    </div>
  );
}

function summarise({ roomName, completedAt, players }: MatchResults) {
  const lines = players.map(({ displayName, purchases, spent, available, earned, outcome }) => {
    const items = purchases.map(
      (p) =>
        `${p.market ? `${p.market.percent}% of ` : ''}${p.snapshot.name} (${formatNumber(p.price)})`,
    );
    const line = `${displayName}: ${items.join(', ') || 'nothing'}. Spent ${formatNumber(spent)}, kept ${formatNumber(available - earned)}.`;
    if (!outcome) return line;
    const { place, total, profit } = outcome;
    return `${place}. ${line} Total ${formatNumber(total)}, ${profit < 0 ? 'loss' : 'profit'} ${formatNumber(Math.abs(profit))}.`;
  });
  return [`${roomName}, ${formatDate(completedAt)}`, ...lines].join('\n');
}

export function Results({ matchId }: { matchId: string }) {
  const me = useMe();
  const [showBids, setShowBids] = useState(false);
  const { message, copy } = useCopy('Your browser blocked copying on this page.');
  const results = useQuery({
    queryKey: ['results', matchId],
    queryFn: ({ signal }) =>
      api(`/matches/${encodeURIComponent(matchId)}/results`, matchResultsSchema, { signal }),
  });
  if (results.isPending) return <Loading label="Loading the results" />;
  if (results.data === undefined) {
    return <Failure error={results.error} onRetry={() => void results.refetch()} />;
  }
  const { roomName, completedAt, players, unsold, notOffered } = results.data;
  const played = players.some((p) => p.userId === me.id);
  const winners = players.filter((p) => p.outcome?.place === 1);
  const winnerNames = winners
    .map((p) => (p.userId === me.id ? 'you' : p.displayName))
    .join(' and ');
  const sales = players.flatMap((p) =>
    p.purchases.map((sale) => ({ ...sale, buyer: p.userId === me.id ? 'You' : p.displayName })),
  );
  const top = sales.toSorted((a, b) => b.price - a.price)[0];
  return (
    <div className="space-y-6">
      <PageTitle tab={roomName}>
        <span className="break-words">{roomName}</span>
      </PageTitle>
      <div>
        <p className="text-lg">The auction is over. Here is who bought what.</p>
        {winners[0]?.outcome && (
          <p className="text-lg">
            {winners.length > 1 ? 'Shared first place' : 'Winner'}:{' '}
            <strong className="text-gold">{winnerNames}</strong>, with{' '}
            {formatCredits(winners[0].outcome.total)} in total.
          </p>
        )}
        <p className="text-muted">
          {formatDate(completedAt)}.{' '}
          {top &&
            `Highest price: ${top.snapshot.name}, ${formatCredits(top.price)}, bought by ${top.buyer === 'You' ? 'you' : top.buyer}.`}
        </p>
      </div>
      {played && <Rematch matchId={matchId} />}
      {players.map((player) => (
        <PlayerResult key={player.userId} player={player} isMe={player.userId === me.id} />
      ))}
      <Leftovers title="Unsold" items={unsold} />
      <Leftovers title="Not offered" items={notOffered} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={secondaryButton}
          aria-expanded={showBids}
          onClick={() => setShowBids(!showBids)}
        >
          {showBids ? 'Hide all bids' : 'Show all bids'}
        </button>
        {played && (
          <Link to={`/credits?match=${matchId}`} className={secondaryButton}>
            Your credit history
          </Link>
        )}
        <button
          type="button"
          className={secondaryButton}
          onClick={() => void copy(summarise(results.data), 'Summary copied.')}
        >
          Copy summary
        </button>
        <Link to="/dashboard" className={secondaryButton}>
          Go to the home page
        </Link>
      </div>
      <p role="status" className="min-h-6 text-sm text-muted">
        {message}
      </p>
      {showBids && (
        <section className="panel p-5" aria-label="All bids">
          <h2 className="mb-2 text-xl">All bids</h2>
          <BidLog matchId={matchId} />
        </section>
      )}
    </div>
  );
}
