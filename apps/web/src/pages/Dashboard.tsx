import { currentRoomSchema, matchHistorySchema, roomViewSchema } from '@auction/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Avatar } from '../components/Avatar.tsx';
import { ArrowIcon, BookIcon } from '../components/icons.tsx';
import { MatchList } from '../components/MatchList.tsx';
import {
  Failure,
  goldButton,
  Loading,
  PageTitle,
  secondaryButton,
  textLink,
} from '../components/ui.tsx';
import { useMe } from '../useMe.ts';

/** The room you have a place in, with who is there. */
function YourRoom({ room }: { room: { id: string; name: string } }) {
  const view = useQuery({
    queryKey: ['rooms', room.id, 'banner'],
    queryFn: ({ signal }) => api(`/rooms/${room.id}`, roomViewSchema, { signal }),
    refetchInterval: 5_000,
    staleTime: 0,
  });
  const people = view.data?.participants ?? [];
  return (
    <>
      <p className="inline-flex items-center gap-2 rounded-full border border-[#3da583] bg-[#125247] px-3 py-1 text-sm font-semibold text-[#8df3c4] uppercase">
        <span aria-hidden="true" className="size-2 rounded-full bg-good" />
        {view.data?.match ? 'Auction running' : 'Room open'}
      </p>
      <h2 className="text-2xl break-words text-[#a9e9ff] sm:text-3xl">You are in {room.name}</h2>
      <p>
        {view.data?.match
          ? view.data.match.market
            ? 'The market is open. Your place is kept.'
            : `Item ${view.data.match.item.number} of ${view.data.match.itemCount} is up. Your place is kept.`
          : 'Your place is kept until the auction starts.'}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <Link to={`/rooms/${room.id}`} className={`${goldButton} uppercase`}>
          Enter room
          <ArrowIcon className="size-5" />
        </Link>
        {people.length > 0 && (
          <div className="flex items-center">
            <span className="sr-only">
              {people.length} {people.length === 1 ? 'player' : 'players'} in the room
            </span>
            {people.slice(0, 4).map((p) => (
              <Avatar
                key={p.userId}
                name={p.avatarKey}
                className="-ml-2 size-10 rounded-full border-2 border-[#a9e9ff] first-of-type:ml-0"
              />
            ))}
            {people.length > 4 && (
              <span
                aria-hidden="true"
                className="-ml-2 grid size-10 place-items-center rounded-full border-2 border-[#a9e9ff] bg-raised text-sm font-semibold"
              >
                +{people.length - 4}
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );
}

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
    <div className="space-y-7">
      <div className="flex items-center gap-4 border-b border-line pb-5">
        <span className="rounded-xl p-1 glow">
          <Avatar name={me.avatarKey} className="size-12" />
        </span>
        <div className="min-w-0 flex-1">
          <PageTitle tab="Home">
            <span className="break-words">Hello, {me.displayName}</span>
          </PageTitle>
          <p className="text-muted">@{me.username}</p>
        </div>
        <Link
          to="/rules"
          className="flex min-h-11 min-w-11 items-center justify-end gap-2 font-medium text-muted hover:text-text"
        >
          <BookIcon />
          <span className="max-sm:sr-only">How to play</span>
        </Link>
      </div>

      <section
        aria-label="Play"
        className="relative overflow-hidden rounded-xl border-2 border-neon bg-linear-to-r from-[#152c56] via-[#1f2560] to-[#43246f] shadow-[0_0_1.5rem_#45d6ec40]"
      >
        <img
          src="/ui/arena.svg"
          alt=""
          width="560"
          height="370"
          className="pointer-events-none absolute top-0 right-0 hidden h-full w-auto lg:block"
        />
        <div className="relative max-w-xl space-y-4 p-5 sm:p-7">
          {current.data?.room ? (
            <YourRoom room={current.data.room} />
          ) : (
            <>
              <h2 className="text-2xl text-[#a9e9ff] sm:text-3xl">Start an auction</h2>
              <p>Create a room and send the code to your friends, or join theirs.</p>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link to="/rooms/new" className={goldButton}>
                  Create a room
                </Link>
                <Link to="/join" className={secondaryButton}>
                  Join with a code
                </Link>
                <Link to="/rooms" className={secondaryButton}>
                  Browse live rooms
                </Link>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-xl">Recent matches</h2>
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
