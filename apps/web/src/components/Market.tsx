import { MARKET_ROUND_MS } from '@auction/core';
import type { MarketStake, MarketView, MatchView } from '@auction/shared';
import { Countdown } from './Countdown.tsx';
import { ItemImage } from './ItemImage.tsx';
import { Change, PriceLine, Profit } from './Stakes.tsx';
import { badge, formatCr, formatNumber, primaryButton } from './ui.tsx';

/** What the owner got for a stake or, if they still hold it, what it is worth now. */
export const stakeValue = ({ worths, sale }: MarketStake) => sale?.amount ?? worths.at(-1) ?? 0;

function StakeName({ stake }: { stake: MarketStake }) {
  return (
    <p className="font-semibold break-words">
      {stake.percent}% of {stake.snapshot.name}
    </p>
  );
}

function OwnStake({
  stake,
  rounds,
  disabled,
  onSell,
}: {
  stake: MarketStake;
  rounds: number;
  disabled: boolean;
  onSell: () => void;
}) {
  const now = stake.worths.at(-1) ?? 0;
  return (
    <li className="space-y-3 py-4">
      <div className="flex items-center gap-3">
        <ItemImage item={stake.snapshot} className="w-14! shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <StakeName stake={stake} />
          <p className="text-sm text-muted tabular-nums">Paid {formatNumber(stake.paid)}</p>
        </div>
        <PriceLine worths={stake.worths} paid={stake.paid} rounds={rounds} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="tabular-nums">
          <p>
            <strong className="text-lg">{formatCr(now)}</strong>{' '}
            <span className="ml-1 text-sm font-semibold">
              <Change worths={stake.worths} />
            </span>
          </p>
          <p className="text-sm font-semibold">
            {stake.sale && `Sold for ${formatNumber(stake.sale.amount)}. `}
            <Profit amount={stakeValue(stake) - stake.paid} />
          </p>
        </div>
        {!stake.sale && (
          <button
            type="button"
            className={primaryButton}
            disabled={disabled}
            aria-label={`Sell now: ${stake.snapshot.name} for ${formatCr(now)}`}
            onClick={onSell}
          >
            Sell now
          </button>
        )}
      </div>
    </li>
  );
}

/** The made-up stock market after the last item. */
export function Market({
  match,
  market,
  userId,
  now,
  busy,
  onSell,
}: {
  match: MatchView;
  market: MarketView;
  userId: string;
  now: number;
  busy: boolean;
  onSell: (stake: { matchItemId: string; worth: number }) => void;
}) {
  const paused = match.pausedRemainingMs !== null;
  const last = match.ending || market.round + 1 >= market.rounds;
  const mine = market.stakes.filter((stake) => stake.ownerId === userId);
  const others = market.stakes.filter((stake) => stake.ownerId !== userId);
  const seated = match.players.some((p) => p.userId === userId);
  const closing = match.dueAt !== null && Date.parse(match.dueAt) <= now;
  const profit = mine.reduce((sum, stake) => sum + stakeValue(stake) - stake.paid, 0);
  return (
    <>
      <section className="panel space-y-4 p-4 sm:p-5" aria-label="Market">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <p className={badge}>Made-up market</p>
            <h2 className="text-xl sm:text-2xl">
              {last ? 'Last chance to sell' : 'Sell now, or wait for a better price?'}
            </h2>
          </div>
          <div className="w-36 shrink-0 sm:w-48">
            <Countdown
              match={match}
              total={MARKET_ROUND_MS / 1000}
              label="Prices move in"
              doneLabel="Moving"
              now={now}
            />
          </div>
        </div>
        <div>
          <h3 className="text-muted">Silly news, right about 4 times in 5</h3>
          <ul className="mt-1 divide-y divide-line">
            {market.news.map(({ matchItemId, kind, headline }) => {
              const stake = market.stakes.find((s) => s.id === matchItemId);
              return (
                <li key={matchItemId} className="flex items-center gap-3 py-2.5">
                  {stake && (
                    <ItemImage item={stake.snapshot} className="w-11! shrink-0 rounded-md" />
                  )}
                  <div className="min-w-0 flex-1 gap-3 sm:flex sm:items-center">
                    <p className="min-w-0 flex-1 break-words">{headline}</p>
                    <p
                      className={`shrink-0 text-sm font-semibold ${kind === 'GOOD' ? 'text-good' : 'text-bad'}`}
                    >
                      <span aria-hidden="true">{kind === 'GOOD' ? '▲' : '▼'} </span>
                      {kind === 'GOOD' ? 'Good sign' : 'Bad sign'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {seated && (
        <section className="panel p-4 sm:p-5" aria-label="Your shares">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 className="text-lg">Your shares</h2>
            {mine.length > 0 && (
              <p className="text-lg font-bold tabular-nums">
                <Profit amount={profit} />
              </p>
            )}
          </div>
          {mine.length === 0 ? (
            <p className="mt-2 text-muted">You bought nothing, so your credits are safe.</p>
          ) : (
            <ul className="divide-y divide-line">
              {mine.map((stake) => (
                <OwnStake
                  key={stake.id}
                  stake={stake}
                  rounds={market.rounds}
                  disabled={busy || paused || closing}
                  onSell={() =>
                    onSell({ matchItemId: stake.id, worth: stake.worths.at(-1) as number })
                  }
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {others.length > 0 && (
        <section className="panel p-4 sm:p-5">
          <h2 className="text-lg">{seated ? 'Everyone else' : 'All shares'}</h2>
          <ul className="mt-1 divide-y divide-line">
            {others.map((stake) => (
              <li key={stake.id} className="flex items-center gap-3 py-2.5">
                <ItemImage item={stake.snapshot} className="w-11! shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <StakeName stake={stake} />
                  <p className="truncate text-sm text-muted">
                    {match.players.find((p) => p.userId === stake.ownerId)?.displayName}
                    {stake.sale && `, sold for ${formatNumber(stake.sale.amount)}`}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="font-semibold">{formatCr(stake.worths.at(-1) ?? 0)}</p>
                  <p className="text-sm font-semibold">
                    <Change worths={stake.worths} />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
