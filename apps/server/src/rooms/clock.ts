import type { RoomView } from '@auction/shared';
import type { FastifyBaseLogger } from 'fastify';

const RETRY_MS = 1_000;

/**
 * Wakes each running match when its item closes or the next one opens. The timers only decide when
 * to look. The database holds the deadline, and `advance` checks it again under the room's lock.
 */
export function createMatchClock(
  advance: (roomId: string) => Promise<RoomView>,
  log: FastifyBaseLogger,
) {
  const timers = new Map<string, NodeJS.Timeout>();
  /** The newest state seen per room, because results can arrive out of order. */
  const sequences = new Map<string, number>();
  let stopped = false;

  function wake(roomId: string, step = advance) {
    step(roomId).then(watch, (error: unknown) => {
      log.error({ err: error, roomId }, 'could not advance a match');
      schedule(roomId, RETRY_MS, step);
    });
  }

  function schedule(roomId: string, delayMs: number, step = advance) {
    clearTimeout(timers.get(roomId));
    if (stopped) return;
    timers.set(
      roomId,
      setTimeout(() => wake(roomId, step), delayMs),
    );
  }

  function watch({ id, status, sequence, match }: RoomView) {
    if (sequence < (sequences.get(id) ?? 0)) return;
    if (status === 'IN_PROGRESS' && match?.dueAt) {
      sequences.set(id, sequence);
      schedule(id, Math.max(0, Date.parse(match.dueAt) - Date.now()));
      return;
    }
    clearTimeout(timers.get(id));
    timers.delete(id);
    if (status === 'PAUSED') sequences.set(id, sequence);
    else sequences.delete(id);
  }

  return {
    watch,
    wake,
    wakeIfUnwatched(roomId: string) {
      if (!timers.has(roomId)) wake(roomId);
    },
    stop() {
      stopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
