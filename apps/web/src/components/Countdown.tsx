import type { MatchView } from '@auction/shared';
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
  total,
  label = 'Time left',
  doneLabel = 'Closing',
  now,
}: {
  match: MatchView;
  /** Seconds in a full circle. */
  total: number;
  label?: string;
  doneLabel?: string;
  now: number;
}) {
  const paused = match.pausedRemainingMs !== null;
  const seconds = paused
    ? Math.ceil((match.pausedRemainingMs ?? 0) / 1000)
    : (secondsUntil(match.dueAt, now) ?? 0);
  const low = !paused && seconds <= 5;
  const left = Math.min(1, seconds / total);
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-sm text-muted">{paused ? 'Paused with' : label}</p>
        <p
          role="timer"
          className={`font-bold tabular-nums ${seconds === 0 ? 'text-xl sm:text-3xl' : 'text-2xl sm:text-4xl'} ${low ? 'text-bad' : ''}`}
        >
          {seconds === 0 ? doneLabel : `${seconds}s`}
        </p>
      </div>
      <svg
        viewBox="0 0 80 80"
        aria-hidden="true"
        className={`size-14 shrink-0 -rotate-90 sm:size-20 ${low ? 'text-bad' : 'text-neon'}`}
      >
        <circle cx="40" cy="40" r="34" fill="none" stroke="var(--color-line)" strokeWidth="8" />
        <circle
          cx="40"
          cy="40"
          r="34"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray={`${left} 1`}
          opacity={left === 0 ? 0 : 1}
        />
      </svg>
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
