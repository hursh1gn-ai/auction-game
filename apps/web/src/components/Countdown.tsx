import type { AuctionConfig, MatchView } from '@auction/shared';
import { useEffect, useState } from 'react';

/** The server's time, as well as this browser can tell. For display only. */
export function useServerTime(clockOffset: number) {
  const [time, setTime] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setTime(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return time + clockOffset;
}

export const secondsUntil = (dueAt: string | null, now: number) =>
  dueAt === null ? null : Math.max(0, Math.ceil((Date.parse(dueAt) - now) / 1000));

export function Countdown({
  match,
  config,
  now,
}: {
  match: MatchView;
  config: AuctionConfig;
  now: number;
}) {
  const paused = match.pausedRemainingMs !== null;
  const seconds = paused
    ? Math.ceil((match.pausedRemainingMs ?? 0) / 1000)
    : (secondsUntil(match.dueAt, now) ?? 0);
  const low = !paused && seconds <= 5;
  return (
    <div>
      <p className="text-sm text-muted">{paused ? 'Paused with' : 'Time left'}</p>
      <p
        role="timer"
        className={`font-display text-5xl leading-none font-bold tabular-nums sm:text-6xl ${low ? 'text-bad' : ''}`}
      >
        {seconds === 0 ? 'Closing' : `${seconds}s`}
      </p>
      <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
        <div
          className={`h-full rounded-full ${low ? 'bg-bad' : 'bg-accent'}`}
          style={{ width: `${Math.min(100, (seconds / config.timerSeconds) * 100)}%` }}
        />
      </div>
      <p role="status" className="sr-only">
        {!paused && seconds <= 5 && seconds > 0
          ? '5 seconds left'
          : !paused && seconds <= 10 && seconds > 5
            ? '10 seconds left'
            : ''}
      </p>
    </div>
  );
}
