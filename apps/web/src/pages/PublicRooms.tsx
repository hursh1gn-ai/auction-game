import { publicRoomsSchema, type RoomPreview, roomViewSchema } from '@auction/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.ts';
import { RoomRules } from '../components/RoomRules.tsx';
import {
  Failure,
  Loading,
  messageFor,
  Notice,
  PageTitle,
  primaryButton,
  textLink,
} from '../components/ui.tsx';

export function PublicRoomsPage() {
  const navigate = useNavigate();
  const rooms = useQuery({
    queryKey: ['rooms', 'public'],
    queryFn: ({ signal }) => api('/rooms', publicRoomsSchema, { signal }),
    refetchInterval: 5_000,
  });
  const join = useMutation({
    mutationFn: ({ id, canWatch }: RoomPreview) =>
      api(`/rooms/${id}/${canWatch ? 'watch' : 'join'}`, roomViewSchema, { method: 'POST' }),
    onSuccess: (room) => navigate(`/rooms/${room.id}`),
    onError: () => void rooms.refetch(),
  });
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle tab="Public rooms">Public rooms</PageTitle>
      {join.isError && <Notice kind="bad">{messageFor(join.error)}</Notice>}
      {rooms.data ? (
        rooms.data.rooms.length > 0 ? (
          <ul className="space-y-3">
            {rooms.data.rooms.map((room) => (
              <li key={room.id} className="panel space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-2xl break-words">{room.name}</h2>
                    <p className="text-muted">
                      Hosted by {room.hostName}. {room.participantCount} of{' '}
                      {room.config.maxParticipants} places taken.
                      {room.canWatch && ' Already started.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={primaryButton}
                    disabled={join.isPending}
                    aria-label={`${room.canWatch ? 'Watch' : 'Join'} ${room.name}`}
                    onClick={() => join.mutate(room)}
                  >
                    {room.canWatch ? 'Watch' : 'Join'}
                  </button>
                </div>
                <details>
                  <summary className="min-h-6 cursor-pointer font-medium">Rules</summary>
                  <div className="mt-3">
                    <RoomRules config={room.config} category={room.categoryName} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel p-8 text-center text-muted">
            No public rooms are open.{' '}
            <Link to="/rooms/new" className={textLink}>
              Create one
            </Link>
          </p>
        )
      ) : rooms.isError ? (
        <Failure error={rooms.error} onRetry={() => void rooms.refetch()} />
      ) : (
        <Loading label="Loading rooms" />
      )}
    </div>
  );
}
