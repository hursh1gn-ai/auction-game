import {
  APP_NAME,
  type Participant,
  roomViewSchema,
  type RoomView,
  startBlockers,
} from '@auction/shared';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { api, post } from '../api.ts';
import { AuctionRoom } from '../components/AuctionRoom.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { ChatPanel } from '../components/ChatPanel.tsx';
import { type ChosenPerson, OptionsButton, PersonDialog } from '../components/PersonDialog.tsx';
import { RoomRules } from '../components/RoomRules.tsx';
import { RoomSettingsForm } from '../components/RoomSettingsForm.tsx';
import { ShareCode } from '../components/ShareCode.tsx';
import {
  dangerButton,
  formatCr,
  Loading,
  messageFor,
  Notice,
  PageTitle,
  primaryButton,
  secondaryButton,
} from '../components/ui.tsx';
import { HeaderSlot } from '../headerSlot.ts';
import { useMe } from '../useMe.ts';
import { type Connection, useRoom } from '../useRoom.ts';

const departures: Record<string, string> = {
  removed: 'The host removed you from this room.',
  left: 'You left this room.',
  away: 'You were away for too long, so your place was freed.',
  closed_by_host: 'The host closed this room.',
  everyone_left: 'This room has closed.',
  abandoned: 'This room closed because nobody was here.',
  closed_by_staff: 'A moderator closed this room.',
};

function ConnectionStatus({
  connection,
  onRetry,
}: {
  connection: Connection;
  onRetry: () => void;
}) {
  if (connection === 'live') {
    return (
      <p
        role="status"
        className="shrink-0 rounded-md border border-[#2f8a56] bg-[#174a34] px-2 py-0.5 text-sm font-semibold text-good uppercase"
      >
        <span aria-hidden="true">● </span>Live
      </p>
    );
  }
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 font-medium text-gold">
      <span>
        <span aria-hidden="true">○ </span>
        {connection === 'connecting' ? 'Connecting…' : 'Connection lost. Reconnecting…'}
      </span>
      {connection === 'reconnecting' && (
        <button type="button" className={secondaryButton} onClick={onRetry}>
          Reconnect now
        </button>
      )}
    </div>
  );
}

interface PersonProps {
  person: Participant;
  isMe: boolean;
  isHost: boolean;
  /** Given to the host, for other people. */
  onRemove?: (() => void) | undefined;
  onMakeHost?: (() => void) | undefined;
  onOptions: () => void;
  disabled: boolean;
}

function Person({ person, isMe, isHost, onRemove, onMakeHost, onOptions, disabled }: PersonProps) {
  const state = !person.connected
    ? { icon: '○', text: 'Offline', color: 'text-muted' }
    : isHost
      ? { icon: '★', text: 'Host', color: 'text-gold' }
      : person.ready
        ? { icon: '✓', text: 'Ready', color: 'text-good' }
        : { icon: '…', text: 'Not ready', color: 'text-muted' };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <Avatar
        name={person.avatarKey}
        className={`size-11 ${person.connected ? '' : 'opacity-50'}`}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {person.displayName}
          {isMe && <span className="font-normal text-muted"> (you)</span>}
        </p>
        <p className="truncate text-sm text-muted">
          @{person.username}
          {person.muted && ', muted'}
        </p>
      </div>
      <p className={`font-medium ${state.color}`}>
        <span aria-hidden="true">{state.icon} </span>
        {isHost && !person.connected ? 'Host, offline' : state.text}
      </p>
      {!isMe && <OptionsButton name={person.displayName} onClick={onOptions} />}
      {onRemove && onMakeHost && (
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            className={secondaryButton}
            disabled={disabled}
            aria-label={`Make host: ${person.displayName}`}
            onClick={onMakeHost}
          >
            Make host
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={disabled}
            aria-label={`Remove ${person.displayName}`}
            onClick={onRemove}
          >
            Remove
          </button>
        </div>
      )}
    </li>
  );
}

function Lobby({
  room,
  live,
  receive,
  onChoose,
  chat,
}: {
  room: RoomView;
  live: boolean;
  receive: (r: RoomView) => void;
  onChoose: (person: ChosenPerson) => void;
  chat: ReactNode;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const isHost = room.hostUserId === me.id;
  const self = room.participants.find((p) => p.userId === me.id);
  const checking = room.status === 'READY_CHECK';
  const blockers = startBlockers(room);

  const change = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) =>
      api(`/rooms/${room.id}/${path}`, roomViewSchema, { method: 'POST', body }),
    onSuccess: receive,
  });
  const exit = useMutation({
    mutationFn: (path: 'leave' | 'close') => post(`/rooms/${room.id}/${path}`),
    onSuccess: () => navigate('/dashboard'),
  });
  const busy = change.isPending || exit.isPending || !live;
  const failed = change.error ?? exit.error;
  const setReady = (ready: boolean) => change.mutate({ path: 'ready', body: { ready } });

  if (editing && isHost && !checking) {
    return (
      <section className="panel max-w-2xl space-y-5 p-5 sm:p-6">
        <h2 className="text-xl">Room settings</h2>
        <p className="text-muted">Saving asks everyone to mark themselves ready again.</p>
        <RoomSettingsForm
          initial={{ name: room.name, visibility: room.visibility, config: room.config }}
          submitLabel="Save settings"
          busyLabel="Saving…"
          onSubmit={async (settings) => {
            const body = settings;
            receive(
              await api(`/rooms/${room.id}/config`, roomViewSchema, { method: 'PATCH', body }),
            );
            setEditing(false);
          }}
        />
        <button type="button" className={secondaryButton} onClick={() => setEditing(false)}>
          Cancel
        </button>
      </section>
    );
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-5">
        {!isHost && self && (
          <section
            className={`panel flex flex-wrap items-center justify-between gap-4 p-5 ${checking && !self.ready ? 'border-gold' : ''}`}
          >
            <p className="font-medium">
              {self.ready
                ? 'You are ready. The host will start the match.'
                : checking
                  ? 'The host wants to start. Are you ready?'
                  : 'Tell the host when you are ready.'}
            </p>
            <button
              type="button"
              className={self.ready ? secondaryButton : primaryButton}
              disabled={busy}
              onClick={() => setReady(!self.ready)}
            >
              {self.ready ? 'I am not ready' : 'I am ready'}
            </button>
          </section>
        )}
        <section className="panel p-5 sm:p-6">
          <h2 className="text-xl">
            Players{' '}
            <span className="text-muted">
              {room.participants.length} of {room.config.maxParticipants}
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {room.participants.map((person) => {
              const manage = isHost && person.userId !== me.id;
              const body = { userId: person.userId };
              return (
                <Person
                  key={person.userId}
                  person={person}
                  isMe={person.userId === me.id}
                  isHost={person.userId === room.hostUserId}
                  disabled={busy}
                  onOptions={() =>
                    onChoose({ userId: person.userId, displayName: person.displayName })
                  }
                  onRemove={manage ? () => change.mutate({ path: 'remove', body }) : undefined}
                  onMakeHost={manage ? () => change.mutate({ path: 'host', body }) : undefined}
                />
              );
            })}
          </ul>
        </section>
        {isHost && (
          <section className="panel space-y-4 p-5 sm:p-6">
            <h2 className="text-xl">Start the match</h2>
            {blockers.length > 0 ? (
              <ul className="space-y-1">
                {blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            ) : (
              <Notice kind="good">Everyone is ready.</Notice>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className={secondaryButton}
                disabled={busy}
                onClick={() => change.mutate({ path: 'ready-check', body: { open: !checking } })}
              >
                {checking ? 'Cancel ready check' : 'Ask if everyone is ready'}
              </button>
              <button
                type="button"
                className={primaryButton}
                disabled={busy || blockers.length > 0}
                onClick={() => change.mutate({ path: 'start', body: {} })}
              >
                Start auction
              </button>
            </div>
          </section>
        )}
        {failed && <Notice kind="bad">{messageFor(failed)}</Notice>}
        {chat}
      </div>

      <div className="space-y-5">
        {room.joinCode && (
          <section className="panel p-5 sm:p-6">
            <ShareCode code={room.joinCode} />
          </section>
        )}
        <section className="panel space-y-4 p-5 sm:p-6">
          <h2 className="text-xl">Rules</h2>
          <RoomRules config={room.config} category={room.categoryName} />
          {isHost && (
            <>
              <button
                type="button"
                className={secondaryButton}
                disabled={busy || checking}
                onClick={() => setEditing(true)}
              >
                Change settings
              </button>
              {checking && (
                <p className="text-sm text-muted">Settings are locked during the ready check.</p>
              )}
            </>
          )}
        </section>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={() => exit.mutate('leave')}
          >
            Leave room
          </button>
          {isHost && (
            <ConfirmButton
              label="Close room"
              title="Close this room?"
              confirmLabel="Close room for everyone"
              cancelLabel="Keep it open"
              className={dangerButton}
              disabled={busy}
              onConfirm={() => exit.mutate('close')}
            >
              Everyone will be sent out, and the room code will stop working.
            </ConfirmButton>
          )}
        </div>
      </div>
    </div>
  );
}

export function RoomPage() {
  const { roomId = '' } = useParams();
  return <OpenRoom key={roomId} roomId={roomId} />;
}

function OpenRoom({ roomId }: { roomId: string }) {
  const me = useMe();
  const slot = useContext(HeaderSlot);
  const followed = useRoom(roomId, me.id);
  const { room, connection, refusal, departure, receive, reconnect } = followed;
  const [person, setPerson] = useState<ChosenPerson | null>(null);

  const ended = departure ? (departures[departure] ?? 'You are no longer in this room.') : refusal;
  if (ended) {
    return (
      <div className="mx-auto max-w-md space-y-5 py-12 text-center">
        <PageTitle tab="Room">Out of the room</PageTitle>
        <p role="alert">{ended}</p>
        <Link to="/dashboard" className={primaryButton}>
          Go to the home page
        </Link>
      </div>
    );
  }
  if (!room) {
    return connection === 'connecting' ? (
      <Loading label="Opening the room" />
    ) : (
      <div className="mx-auto max-w-md py-12">
        <ConnectionStatus connection={connection} onRetry={reconnect} />
      </div>
    );
  }
  const live = connection === 'live';
  const self = room.participants.find((p) => p.userId === me.id);
  const chat = self && room.config.allowChat && (
    <ChatPanel
      messages={followed.chat}
      live={live}
      muted={self.muted}
      sendChat={followed.sendChat}
      onChoose={setPerson}
    />
  );
  if (room.match && room.status === 'COMPLETED') {
    return <Navigate to={`/matches/${room.match.id}`} replace />;
  }
  const seat = room.match?.players.find((p) => p.userId === me.id);
  const lastItem =
    room.match && (room.match.ending || room.match.item.number === room.match.itemCount);
  const header = (
    <>
      <div className="min-w-0 flex-1 border-line sm:border-l sm:pl-5">
        <title>{`${room.name} · ${APP_NAME}`}</title>
        <div className="flex items-center gap-3">
          <h1 className="truncate text-lg sm:text-xl">{room.name}</h1>
          {live && <ConnectionStatus connection={connection} onRetry={reconnect} />}
        </div>
        <p className="truncate text-sm text-muted">
          {room.match?.market
            ? `Market, round ${room.match.market.round + 1} of ${room.match.market.rounds}${room.match.ending ? ', the last one' : ''}`
            : room.match
              ? `Item ${room.match.item.number} of ${room.match.itemCount}${lastItem ? ', the last one' : ''}`
              : 'Waiting to start'}
        </p>
      </div>
      <Avatar name={me.avatarKey} className="size-10" />
      <div className="hidden max-w-48 min-w-0 md:block">
        <p className="truncate font-semibold">
          {me.displayName}
          {room.hostUserId === me.id && ' (host)'}
        </p>
        <p className="text-sm text-muted tabular-nums">
          {seat ? formatCr(seat.available) : room.match ? 'Watching' : `@${me.username}`}
        </p>
      </div>
    </>
  );
  return (
    <div className="space-y-6">
      {slot && createPortal(header, slot)}
      {!live && <ConnectionStatus connection={connection} onRetry={reconnect} />}
      {!room.match ? (
        <Lobby room={room} live={live} receive={receive} onChoose={setPerson} chat={chat} />
      ) : (
        <AuctionRoom
          room={room}
          match={room.match}
          live={live}
          clockOffset={followed.clockOffset}
          receive={receive}
          placeBid={followed.placeBid}
          onChoose={setPerson}
          chat={chat}
        />
      )}
      {person && (
        <PersonDialog
          room={room}
          person={person}
          receive={receive}
          refreshChat={followed.refreshChat}
          onClose={() => setPerson(null)}
        />
      )}
    </div>
  );
}
