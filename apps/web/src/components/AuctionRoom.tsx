import { type BidReply, type MatchPlayer, roomViewSchema, type RoomView } from '@auction/shared';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, post } from '../api.ts';
import { useMe } from '../useMe.ts';
import { Avatar } from './Avatar.tsx';
import { BidControls } from './BidControls.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { Countdown, secondsUntil, useServerTime } from './Countdown.tsx';
import { ItemImage } from './ItemImage.tsx';
import { type ChosenPerson, OptionsButton } from './PersonDialog.tsx';
import { ShareCode } from './ShareCode.tsx';
import { formatCredits, formatNumber, messageFor, Notice, secondaryButton } from './ui.tsx';

function Player({
  player,
  isMe,
  isHost,
  leading,
  onOptions,
}: {
  player: MatchPlayer;
  isMe: boolean;
  isHost: boolean;
  leading: boolean;
  /** Left out for spectators, who cannot report from here. */
  onOptions?: (() => void) | undefined;
}) {
  const away = player.left ? 'Left' : player.connected ? null : 'Offline';
  const facts = [
    isHost && 'Host',
    away,
    player.itemsWon > 0 && `${player.itemsWon} ${player.itemsWon === 1 ? 'item' : 'items'} won`,
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Avatar name={player.avatarKey} className={`size-9 ${away ? 'opacity-50' : ''}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {player.displayName}
          {isMe && <span className="font-normal text-muted"> (you)</span>}
        </p>
        <p className="text-sm text-muted">{facts.join(', ')}</p>
      </div>
      <div className="text-right">
        <p className="font-semibold tabular-nums">{formatNumber(player.available)}</p>
        <p className={`text-sm ${leading ? 'text-good' : 'text-muted'}`}>
          {leading ? '✓ Leading' : 'available'}
        </p>
      </div>
      {onOptions && !isMe && <OptionsButton name={player.displayName} onClick={onOptions} />}
    </li>
  );
}

export function AuctionRoom({
  room,
  match,
  live,
  clockOffset,
  receive,
  placeBid,
  onChoose,
  chat,
}: {
  room: RoomView;
  match: NonNullable<RoomView['match']>;
  live: boolean;
  clockOffset: number;
  receive: (room: RoomView) => void;
  placeBid: (matchItemId: string, amount: number) => Promise<BidReply>;
  onChoose: (person: ChosenPerson) => void;
  chat: ReactNode;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const now = useServerTime(clockOffset);
  const { item, players } = match;
  const { snapshot, bids } = item;
  const highest = bids[0];
  const mine = players.find((p) => p.userId === me.id);
  /** Spectators see everything here except the controls and the chat. */
  const seated = room.participants.some((p) => p.userId === me.id);
  const isHost = room.hostUserId === me.id;
  const open = item.status === 'IN_AUCTION';
  const paused = room.status === 'PAUSED';
  const seconds = secondsUntil(match.dueAt, now);
  const last = match.ending || item.number === match.itemCount;

  const control = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) =>
      api(`/rooms/${room.id}/${path}`, roomViewSchema, { method: 'POST', body }),
    onSuccess: receive,
  });
  const leave = useMutation({
    mutationFn: () => post(`/rooms/${room.id}/leave`),
    onSuccess: () => navigate('/dashboard'),
  });
  const busy = control.isPending || leave.isPending || !live;
  const failed = control.error ?? leave.error;
  const nameOf = (bid: { userId: string; displayName: string }) =>
    bid.userId === me.id ? 'You' : bid.displayName;

  return (
    <div
      className={`grid items-start gap-5 lg:grid-cols-[3fr_2fr] ${seated ? 'max-md:pb-44' : ''}`}
    >
      <div className="space-y-5">
        <section className="panel overflow-hidden" aria-label="Item">
          <div className="grid grid-cols-[2fr_3fr] sm:grid-cols-2">
            <ItemImage item={snapshot} className="h-full" />
            <div className="space-y-1 p-4 sm:p-5">
              <p className="text-sm text-muted">
                Item {item.number} of {match.itemCount}
                {match.ending && ', the last one'}
              </p>
              <h2 className="text-2xl sm:text-4xl">{snapshot.name}</h2>
              <p className="text-sm text-muted">{snapshot.category.name}</p>
              <p className="hidden pt-2 sm:block">{snapshot.description}</p>
              {item.valueHint && (
                <p className="pt-2 text-sm sm:text-base">
                  <span className="text-muted">Secretly worth</span>{' '}
                  <strong className="tabular-nums">
                    {formatNumber(item.valueHint.low)} to {formatNumber(item.valueHint.high)}
                  </strong>
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-line p-4 sm:p-5">
            <div role="status" className="min-w-0">
              <p className="text-sm text-muted">
                {open ? (highest ? 'Highest bid' : 'Starts at') : highest ? 'Sold for' : 'Result'}
              </p>
              <p className="font-display text-4xl leading-none font-bold text-gold tabular-nums sm:text-6xl">
                {highest || open ? formatNumber(highest?.amount ?? item.startingPrice) : 'Unsold'}
              </p>
              <p className="mt-2 truncate font-medium">
                {highest ? (
                  <>
                    {open ? '' : 'to '}
                    <span className={highest.userId === me.id ? 'text-good' : ''}>
                      {nameOf(highest)}
                    </span>
                  </>
                ) : (
                  <span className="text-muted">No bids{open && ' yet'}</span>
                )}
              </p>
            </div>
            {open ? (
              <Countdown match={match} config={room.config} now={now} />
            ) : (
              <div>
                <p className="text-sm text-muted">{last ? 'Results in' : 'Next item in'}</p>
                <p className="font-display text-5xl leading-none font-bold tabular-nums sm:text-6xl">
                  {paused ? 'Paused' : `${seconds ?? 0}s`}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* On phones the controls stay within thumb reach, above the navigation. */}
        {seated ? (
          <section
            aria-label="Place a bid"
            className="panel p-4 max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:z-10 max-md:mb-0 max-md:rounded-none max-md:border-x-0 max-md:py-3 sm:p-5"
          >
            {open ? (
              <BidControls
                key={item.id}
                match={match}
                increment={room.config.defaultBidIncrement}
                userId={me.id}
                live={live}
                closing={seconds === 0}
                placeBid={placeBid}
              />
            ) : (
              <p className="font-medium">
                {!highest
                  ? 'Nobody bought this one.'
                  : highest.userId === me.id
                    ? `✓ It is yours for ${formatCredits(highest.amount)}.`
                    : `${highest.displayName} bought it for ${formatCredits(highest.amount)}.`}
              </p>
            )}
          </section>
        ) : (
          <section className="panel flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <p className="font-medium">You are watching. Only the players can bid.</p>
            <Link to="/dashboard" className={secondaryButton}>
              Stop watching
            </Link>
          </section>
        )}

        {seated && mine && (
          <section className="panel p-4 sm:p-5" aria-label="Your credits">
            <dl className="grid grid-cols-3 gap-3">
              {(
                [
                  ['Available', mine.available],
                  ['On your bid', mine.reserved],
                  ['Spent', mine.spent],
                ] as const
              ).map(([label, amount]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="font-display text-2xl font-bold tabular-nums sm:text-3xl">
                    {formatNumber(amount)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {chat}
      </div>

      <div className="space-y-5">
        {isHost && (
          <section className="panel space-y-3 p-4 sm:p-5">
            <h2 className="text-2xl">Host controls</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButton}
                disabled={busy}
                onClick={() => control.mutate({ path: 'pause', body: { paused: !paused } })}
              >
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                className={secondaryButton}
                disabled={busy || paused || !open || Boolean(highest)}
                onClick={() => control.mutate({ path: 'skip', body: { matchItemId: item.id } })}
              >
                Skip item
              </button>
              <ConfirmButton
                label="End auction"
                title="End the auction?"
                confirmLabel="End auction"
                cancelLabel="Keep playing"
                disabled={busy || match.ending}
                onConfirm={() => control.mutate({ path: 'end' })}
              >
                {open
                  ? 'This item finishes normally. The items after it will not be offered.'
                  : 'The remaining items will not be offered.'}
              </ConfirmButton>
            </div>
            <p className="text-sm text-muted">An item can be skipped until someone bids on it.</p>
          </section>
        )}
        {failed && <Notice kind="bad">{messageFor(failed)}</Notice>}
        <section className="panel p-4 sm:p-5">
          <h2 className="text-2xl">Players</h2>
          {room.spectatorCount > 0 && (
            <p className="text-sm text-muted">
              {room.spectatorCount} {room.spectatorCount === 1 ? 'person is' : 'people are'}{' '}
              watching.
            </p>
          )}
          <ul className="mt-1 divide-y divide-line">
            {players.map((player) => (
              <Player
                key={player.userId}
                player={player}
                isMe={player.userId === me.id}
                isHost={player.userId === room.hostUserId}
                leading={open && highest?.userId === player.userId}
                onOptions={
                  seated
                    ? () => onChoose({ userId: player.userId, displayName: player.displayName })
                    : undefined
                }
              />
            ))}
          </ul>
        </section>
        <section className="panel p-4 sm:p-5">
          <h2 className="text-2xl">Bids on this item</h2>
          {bids.length === 0 ? (
            <p className="mt-2 text-muted">No bids{open && ' yet'}.</p>
          ) : (
            <ol className="mt-1 divide-y divide-line">
              {bids.slice(0, 8).map((bid) => (
                <li key={bid.id} className="flex justify-between gap-3 py-2">
                  <span className="truncate">{nameOf(bid)}</span>
                  <span className="font-semibold tabular-nums">{formatNumber(bid.amount)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        {seated && room.config.allowSpectators && room.joinCode && (
          <section className="panel p-4 sm:p-5">
            <p className="mb-3 font-medium">Friends can watch with this code.</p>
            <ShareCode code={room.joinCode} />
          </section>
        )}
        {seated && (
          <ConfirmButton
            label="Leave auction"
            title="Leave the auction?"
            confirmLabel="Leave auction"
            cancelLabel="Stay"
            disabled={busy}
            onConfirm={() => leave.mutate()}
          >
            You cannot come back to this auction. You keep what you won, and if you have the highest
            bid now, it still counts.
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
