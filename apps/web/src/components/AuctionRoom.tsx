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
import { Market } from './Market.tsx';
import { type ChosenPerson, OptionsButton } from './PersonDialog.tsx';
import { ShareCode } from './ShareCode.tsx';
import { EyeIcon } from './icons.tsx';
import {
  badge,
  dangerButton,
  formatCr,
  formatCredits,
  formatNumber,
  messageFor,
  Notice,
  secondaryButton,
} from './ui.tsx';

function Player({
  player,
  isMe,
  isHost,
  leading,
  shares,
  onOptions,
}: {
  player: MatchPlayer;
  isMe: boolean;
  isHost: boolean;
  leading: boolean;
  /** What their shares are worth, once the market is open. */
  shares: number | null;
  /** Left out for spectators, who cannot report from here. */
  onOptions?: (() => void) | undefined;
}) {
  const away = player.left ? 'Left' : player.connected ? null : 'Offline';
  const facts = [
    isHost && 'Host',
    away,
    leading && '✓ Leading',
    shares !== null
      ? `${formatNumber(shares)} in shares`
      : player.itemsWon > 0 && `${player.itemsWon} ${player.itemsWon === 1 ? 'item' : 'items'} won`,
  ].filter(Boolean);
  return (
    <li className="flex min-h-14 items-center gap-2 sm:gap-3">
      <Avatar name={player.avatarKey} className={`size-10 ${away ? 'opacity-50' : ''}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {player.displayName}
          {isMe && <span className="font-normal"> (you)</span>}
        </p>
        {facts.length > 0 && (
          <p className={`text-sm ${leading ? 'text-good' : 'text-muted'}`}>{facts.join(', ')}</p>
        )}
      </div>
      <p className="font-semibold tabular-nums">{formatCr(player.available + (shares ?? 0))}</p>
      {onOptions &&
        (isMe ? (
          <span className="hidden w-11 sm:block" />
        ) : (
          <OptionsButton name={player.displayName} onClick={onOptions} />
        ))}
    </li>
  );
}

/** "10s ago", from the server's clock. */
function ago(iso: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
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
  const { item, players, market } = match;
  const { snapshot, bids } = item;
  const highest = bids[0];
  const leader = players.find((p) => p.userId === highest?.userId);
  const mine = players.find((p) => p.userId === me.id);
  /** Spectators see everything here except the controls and the chat. */
  const seated = room.participants.some((p) => p.userId === me.id);
  const isHost = room.hostUserId === me.id;
  const open = item.status === 'IN_AUCTION';
  const paused = room.status === 'PAUSED';
  const seconds = secondsUntil(match.dueAt, now);
  const last = match.ending || item.number === match.itemCount;
  const opensMarket = players.some((p) => p.itemsWon > 0);
  /** Shares that have been sold are already part of the credits. */
  const sharesOf = (userId: string) =>
    market &&
    market.stakes
      .filter((stake) => stake.ownerId === userId && !stake.sale)
      .reduce((sum, stake) => sum + (stake.worths.at(-1) ?? 0), 0);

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
      className={`grid items-start gap-4 sm:gap-5 lg:grid-cols-[1.65fr_1fr] ${seated && !market ? 'max-md:pb-44' : ''}`}
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        {market && (
          <Market
            match={match}
            market={market}
            userId={me.id}
            now={now}
            busy={busy}
            onSell={(stake) => control.mutate({ path: 'sell', body: stake })}
          />
        )}
        {!market && (
          <section className="panel overflow-hidden sm:p-5" aria-label="Item">
            <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] sm:gap-5">
              <div className="grid place-items-center bg-[radial-gradient(circle,#5b2fa8,#1c1539_75%)] py-3 sm:bg-none sm:p-0">
                <ItemImage
                  item={snapshot}
                  className="rounded-lg glow max-sm:h-36! max-sm:w-auto! sm:rounded-xl"
                />
              </div>
              <div className="space-y-2 px-4 pt-3 sm:p-0">
                <h2 className="text-xl break-words sm:text-2xl">
                  {item.stake && `${item.stake.percent}% of `}
                  {snapshot.name}
                </h2>
                <p className={badge}>{snapshot.category.name}</p>
                <p className="hidden sm:block">{snapshot.description}</p>
                {item.stake && (
                  <p>
                    <span className="text-muted">Worth today</span>{' '}
                    <strong className="whitespace-nowrap tabular-nums">
                      {formatCr(item.stake.worth)}
                    </strong>
                  </p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-line p-4 pt-3 sm:mt-5 sm:border-t sm:border-line sm:p-0 sm:pt-5">
              <div role="status" className="min-w-0 pr-3">
                <p className="text-sm text-muted">
                  {open ? (highest ? 'Highest bid' : 'Starts at') : highest ? 'Sold for' : 'Result'}
                </p>
                <p className="text-2xl font-bold whitespace-nowrap text-gold tabular-nums sm:text-4xl">
                  {highest || open ? formatCr(highest?.amount ?? item.startingPrice) : 'Unsold'}
                </p>
                <p className="mt-1 flex items-center gap-2 truncate text-sm sm:text-base">
                  {highest ? (
                    <>
                      {leader && <Avatar name={leader.avatarKey} className="size-6" />}
                      <span
                        className={`truncate ${highest.userId === me.id ? 'font-semibold text-good' : ''}`}
                      >
                        {nameOf(highest)}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">No bids{open && ' yet'}</span>
                  )}
                </p>
              </div>
              <div className="min-w-0 pl-3 sm:pl-5">
                {open ? (
                  <Countdown match={match} total={room.config.timerSeconds} now={now} />
                ) : (
                  <>
                    <p className="text-sm text-muted">
                      {!last ? 'Next item in' : opensMarket ? 'Market opens in' : 'Results in'}
                    </p>
                    <p className="text-2xl font-bold tabular-nums sm:text-4xl">
                      {paused ? 'Paused' : `${seconds ?? 0}s`}
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {/* On phones the controls stay within thumb reach, above the navigation. */}
        {market && seated ? null : seated ? (
          <div className="md:panel md:p-5">
            <section
              aria-label="Place a bid"
              className="max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:z-10 max-md:border-t max-md:border-line max-md:bg-panel max-md:px-4 max-md:py-3"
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
            {mine && (
              <section
                className="max-md:panel max-md:p-4 md:mt-5 md:border-t md:border-line md:pt-4"
                aria-label="Your credits"
              >
                <dl className="grid grid-cols-3 gap-3">
                  {(
                    [
                      ['Available', mine.available],
                      ['Your bid', mine.reserved],
                      ['Spent', mine.spent],
                    ] as const
                  ).map(([label, amount]) => (
                    <div key={label}>
                      <dt className="text-sm text-muted">{label}</dt>
                      <dd className="font-semibold whitespace-nowrap tabular-nums sm:text-xl">
                        {formatCr(amount)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        ) : (
          <section className="panel space-y-4 p-4 sm:p-5">
            <div className="flex gap-3">
              <span className="text-muted">
                <EyeIcon />
              </span>
              <div>
                <h2 className="text-base">Spectator mode</h2>
                <p className="text-muted">You are watching. Only the players can bid.</p>
              </div>
            </div>
            <Link to="/dashboard" className={`${secondaryButton} w-full`}>
              Stop watching
            </Link>
          </section>
        )}

        {chat}
      </div>

      <div className="min-w-0 space-y-4 sm:space-y-5">
        {isHost && (
          <section className="panel grid gap-3 p-4 sm:p-5">
            <h2 className="text-lg">Host controls</h2>
            <div className="flex min-h-11 items-center justify-between gap-3">
              <span id="pause-label">{market ? 'Pause market' : 'Pause auction'}</span>
              <button
                type="button"
                role="switch"
                aria-checked={paused}
                aria-labelledby="pause-label"
                className="group grid min-h-11 w-14 place-items-center disabled:opacity-60"
                disabled={busy}
                onClick={() => control.mutate({ path: 'pause', body: { paused: !paused } })}
              >
                <span className="flex h-7 w-12 items-center rounded-full border border-field-line bg-raised p-0.5 transition-colors group-aria-checked:bg-accent">
                  <span className="size-5.5 rounded-full bg-text transition-transform group-aria-checked:translate-x-5" />
                </span>
              </button>
            </div>
            {!market && (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p>Skip this item</p>
                  <p className="text-sm text-muted">Possible until someone bids on it.</p>
                </div>
                <button
                  type="button"
                  className={secondaryButton}
                  aria-label="Skip item"
                  disabled={busy || paused || !open || Boolean(highest)}
                  onClick={() => control.mutate({ path: 'skip', body: { matchItemId: item.id } })}
                >
                  Skip
                </button>
              </div>
            )}
            <ConfirmButton
              label={market ? 'Close market' : 'End auction'}
              title={market ? 'Close the market early?' : 'End the auction?'}
              confirmLabel={market ? 'Close market' : 'End auction'}
              cancelLabel="Keep playing"
              className={`${dangerButton} w-full`}
              disabled={busy || match.ending}
              onConfirm={() => control.mutate({ path: 'end' })}
            >
              {market
                ? 'The prices move once more, and then the results are shown.'
                : open
                  ? 'This item finishes normally. The items after it will not be offered.'
                  : 'The remaining items will not be offered.'}
            </ConfirmButton>
          </section>
        )}
        {failed && <Notice kind="bad">{messageFor(failed)}</Notice>}
        <section className="panel p-4 sm:p-5">
          <h2 className="text-lg">Players ({players.length})</h2>
          {room.spectatorCount > 0 && (
            <p className="text-sm text-muted">
              {room.spectatorCount} {room.spectatorCount === 1 ? 'person is' : 'people are'}{' '}
              watching.
            </p>
          )}
          <ul className="mt-1">
            {players.map((player) => (
              <Player
                key={player.userId}
                player={player}
                isMe={player.userId === me.id}
                isHost={player.userId === room.hostUserId}
                leading={open && highest?.userId === player.userId}
                shares={sharesOf(player.userId)}
                onOptions={
                  seated
                    ? () => onChoose({ userId: player.userId, displayName: player.displayName })
                    : undefined
                }
              />
            ))}
          </ul>
        </section>
        {!market && (
          <section className="panel p-4 sm:p-5">
            <h2 className="text-lg">Bids on this item</h2>
            {bids.length === 0 ? (
              <p className="mt-2 text-muted">No bids{open && ' yet'}.</p>
            ) : (
              <ol className="mt-1 divide-y divide-line">
                {bids.slice(0, 8).map((bid) => (
                  <li key={bid.id} className="flex items-baseline gap-3 py-2.5">
                    <span className="truncate">{nameOf(bid)}</span>
                    <strong className="font-semibold whitespace-nowrap tabular-nums">
                      {formatCr(bid.amount)}
                    </strong>
                    <span className="ml-auto text-sm whitespace-nowrap text-muted">
                      {ago(bid.acceptedAt, now)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
        {seated && room.config.allowSpectators && room.joinCode && (
          <section className="panel p-4 sm:p-5">
            <ShareCode code={room.joinCode} />
            <p className="mt-2 text-sm text-muted">Friends can watch with this code.</p>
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
            {market
              ? 'You cannot come back. Your shares stay in the market until the end.'
              : 'You cannot come back to this auction. You keep what you won, and if you have the highest bid now, it still counts.'}
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
