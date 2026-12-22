import type { IncomingMessage } from 'node:http';
import { AppError } from './errors.ts';

/**
 * Counts attempts per key in memory, which is enough while there is one server process.
 * `onLimit` runs once each time a key goes over, so that floods show up in the log without
 * flooding it too.
 */
export function createRateLimiter(max: number, windowMs: number, onLimit?: (key: string) => void) {
  const windows = new Map<string, { count: number; endsAt: number }>();
  let tidyAt = 0;
  return (key: string, now = Date.now()) => {
    if (now >= tidyAt) {
      for (const [old, { endsAt }] of windows) if (endsAt <= now) windows.delete(old);
      tidyAt = now + windowMs;
    }
    const current = windows.get(key);
    if (!current || current.endsAt <= now) {
      windows.set(key, { count: 1, endsAt: now + windowMs });
      return;
    }
    current.count += 1;
    if (current.count <= max) return;
    if (current.count === max + 1) onLimit?.(key);
    throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes and try again.');
  };
}

/** The sender's address before Fastify is involved, found by the same rule as `request.ip`. */
export function addressOf(request: IncomingMessage, trustedHops: number) {
  const forwarded = String(request.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean);
  const nearestFirst = [request.socket.remoteAddress ?? '', ...forwarded.reverse()];
  return nearestFirst[Math.min(trustedHops, nearestFirst.length - 1)] ?? '';
}
