import type { MatchHistory } from '@auction/shared';
import { Link } from 'react-router';
import { formatDate, formatNumber } from './ui.tsx';

export function MatchList({ matches }: { matches: MatchHistory['rows'] }) {
  return (
    <ul className="space-y-3">
      {matches.map((match) => (
        <li key={match.matchId}>
          <Link
            to={`/matches/${match.matchId}`}
            className="panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 transition-colors hover:border-accent-strong"
          >
            <span className="min-w-0">
              <span className="block font-display text-2xl font-bold break-words">
                {match.roomName}
              </span>
              <span className="block text-sm break-words text-muted">
                {formatDate(match.completedAt)}, classic auction with {match.players.join(', ')}
                {match.left && '. You left early'}
              </span>
            </span>
            <span className="text-muted">
              Won{' '}
              <strong className="text-text">
                {match.itemsWon} of {match.itemCount}
              </strong>
              , spent <strong className="text-text">{formatNumber(match.spent)}</strong>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
