import { currentRoomSchema, matchHistorySchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Avatar } from '../components/Avatar.tsx';
import { MatchList } from '../components/MatchList.tsx';
import {
  Failure,
  Loading,
  PageTitle,
  primaryButton,
  secondaryButton,
  textLink,
} from '../components/ui.tsx';
import { useMe } from '../useMe.ts';

export function DashboardPage() {
  const me = useMe();
  const current = useQuery({
    queryKey: ['rooms', 'current'],
    queryFn: ({ signal }) => api('/rooms/current', currentRoomSchema, { signal }),
    staleTime: 0,
  });
  const recent = useQuery({
    queryKey: ['me', 'matches', 1],
    queryFn: ({ signal }) => api('/me/matches?page=1', matchHistorySchema, { signal }),
    staleTime: 0,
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
        {current.data?.room ? (
          <>
            <p>
              You have a place in <strong>{current.data.room.name}</strong>.
            </p>
            <Link to={`/rooms/${current.data.room.id}`} className={primaryButton}>
              Return to your room
            </Link>
          </>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link to="/rooms/new" className={primaryButton}>
              Create a room
            </Link>
            <Link to="/join" className={secondaryButton}>
              Join with a code
            </Link>
            <Link to="/rooms" className={secondaryButton}>
              Browse public rooms
            </Link>
          </div>
        )}
        <p>
          <Link to="/rules" className={textLink}>
            Read how to play
          </Link>
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-3xl">Recent matches</h2>
          {recent.data && recent.data.total > 3 && (
            <Link to="/matches" className={textLink}>
              See all {recent.data.total}
            </Link>
          )}
        </div>
        {recent.data ? (
          recent.data.total > 0 ? (
            <MatchList matches={recent.data.rows.slice(0, 3)} />
          ) : (
            <p className="text-muted">Matches you finish will appear here.</p>
          )
        ) : recent.isError ? (
          <Failure error={recent.error} onRetry={() => void recent.refetch()} />
        ) : (
          <Loading label="Loading your matches" />
        )}
      </section>
    </div>
  );
}
