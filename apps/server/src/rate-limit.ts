import { AppError } from './errors.ts';

/** Counts attempts per key in memory, which is enough while there is one server process. */
export function createRateLimiter(max: number, windowMs: number) {
  const windows = new Map<string, { count: number; endsAt: number }>();
  return (key: string, now = Date.now()) => {
    if (windows.size > 10_000) {
      for (const [old, { endsAt }] of windows) if (endsAt <= now) windows.delete(old);
    }
    const current = windows.get(key);
    if (!current || current.endsAt <= now) {
      windows.set(key, { count: 1, endsAt: now + windowMs });
      return;
    }
    if (current.count >= max) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many attempts. Wait a few minutes and try again.',
      );
    }
    current.count += 1;
  };
}
