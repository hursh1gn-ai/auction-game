import {
  type RoomView,
  staffChatSchema,
  staffRoomDetailSchema,
  staffRoomsSchema,
} from '@auction/shared';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { z } from 'zod';
import { Pager } from '../../components/Pager.tsx';
import { StaffAction } from '../../components/StaffAction.tsx';
import { formatTime, PageTitle, textLink } from '../../components/ui.tsx';
import { pageFrom } from '../../pageFrom.ts';
import { useMe } from '../../useMe.ts';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

const statuses: Record<RoomView['status'], string> = {
  WAITING: 'Lobby',
  READY_CHECK: 'Lobby, ready check',
  IN_PROGRESS: 'Running',
  PAUSED: 'Paused',
  COMPLETED: 'Finished',
  CANCELLED: 'Closed',
};

export function RoomsPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const query = useStaffQuery(`rooms?page=${page}`, staffRoomsSchema, 10_000);
  if (!query.data) return <Waiting query={query} />;
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle tab="Rooms">Rooms</PageTitle>
      {query.data.rows.length === 0 && <p className="text-muted">No rooms yet.</p>}
      <ul className="space-y-2">
        {query.data.rows.map((room) => (
          <li key={room.id}>
            <Link
              to={`/admin/rooms/${room.id}`}
              className="panel flex flex-wrap justify-between gap-x-4 p-4 hover:border-accent-strong"
            >
              <span className="min-w-0 break-words">
                <strong>{room.name}</strong>{' '}
                <span className="text-muted">
                  hosted by @{room.host}, {formatTime(room.createdAt)}
                </span>
              </span>
              <span className="text-muted">
                {statuses[room.status]}, {room.playerCount} here
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pager
        label="Room pages"
        page={page}
        pageCount={query.data.pageCount}
        onChange={(next) => setParams({ page: String(next) })}
      />
    </div>
  );
}

type StaffChat = z.infer<typeof staffChatSchema>['messages'];

function ChatRecord({ roomId }: { roomId: string }) {
  const [messages, setMessages] = useState<StaffChat | null>(null);
  return (
    <section className="space-y-3">
      <h2 className="text-3xl">Chat</h2>
      <p className="text-muted">
        This is a private conversation. Reading it is written to the log with your reason.
      </p>
      <StaffAction
        label={messages ? 'Read again' : 'Read chat'}
        title="Read this room’s chat?"
        path={`rooms/${roomId}/chat`}
        onDone={(answer) => setMessages(staffChatSchema.parse(answer).messages)}
      />
      {messages?.length === 0 && <p>Nobody wrote anything.</p>}
      {messages && messages.length > 0 && (
        <ol className="panel divide-y divide-line px-4">
          {messages.map((message) => (
            <li key={message.id} className="py-2 break-words">
              <strong>{message.displayName}</strong> {message.text}
              {message.hidden && <span className="text-gold"> (hidden)</span>}
              <span className="block text-sm text-muted">{formatTime(message.sentAt)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function RoomInspectPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const path = `rooms/${encodeURIComponent(id)}?page=${page}`;
  const query = useStaffQuery(path, staffRoomDetailSchema, 10_000);
  const isAdmin = useMe().role === 'ADMIN';
  if (!query.data) return <Waiting query={query} />;
  const { room, players, events } = query.data;
  const names = new Map(players.map((p) => [p.id, p.username]));
  const describe = (payload: Record<string, unknown>) =>
    Object.entries(payload)
      .map(([key, value]) => {
        const name = typeof value === 'string' ? names.get(value) : undefined;
        return `${key}: ${name ? `@${name}` : typeof value === 'object' ? JSON.stringify(value) : String(value)}`;
      })
      .join(', ');
  const open = room.status !== 'COMPLETED' && room.status !== 'CANCELLED';
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <PageTitle tab={room.name}>
          <span className="break-words">{room.name}</span>
        </PageTitle>
        <p className="text-muted">
          {statuses[room.status]}, {room.visibility === 'PUBLIC' ? 'public' : 'private'}, hosted by
          @{room.host}
        </p>
      </div>
      {isAdmin && open && (
        <StaffAction label="Close room" title="Close this room?" path={`rooms/${room.id}/close`}>
          A running auction ends now. Finished sales stand, and the open bid is given back.
        </StaffAction>
      )}
      <section className="space-y-2">
        <h2 className="text-3xl">Players</h2>
        <ul>
          {players.map((player) => (
            <li key={player.id} className="flex min-h-11 items-center gap-2">
              <Link to={`/admin/players/${player.id}`} className={textLink}>
                {player.displayName} (@{player.username})
              </Link>
              {!player.active && open && <span className="text-muted">left</span>}
            </li>
          ))}
        </ul>
      </section>
      <ChatRecord key={room.id} roomId={room.id} />
      <section className="space-y-3">
        <h2 className="text-3xl">Events</h2>
        <ol className="panel divide-y divide-line px-4">
          {events.rows.map((event) => (
            <li key={event.sequence} className="py-2">
              <p>
                <span className="text-muted">{event.sequence}.</span> <strong>{event.type}</strong>{' '}
                <span className="text-sm text-muted">{formatTime(event.createdAt)}</span>
              </p>
              <p className="text-sm break-all text-muted">{describe(event.payload)}</p>
            </li>
          ))}
        </ol>
        <Pager
          label="Event pages"
          page={page}
          pageCount={events.pageCount}
          onChange={(next) => setParams({ page: String(next) })}
        />
      </section>
    </div>
  );
}
