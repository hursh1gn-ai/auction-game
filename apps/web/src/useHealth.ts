import { healthSchema } from '@auction/shared';
import { useCallback, useEffect, useState } from 'react';

export type ServerStatus = 'checking' | 'ready' | 'database-down' | 'unreachable';

async function fetchStatus(signal: AbortSignal): Promise<ServerStatus> {
  try {
    const response = await fetch('/api/health', { signal });
    const health = healthSchema.parse(await response.json());
    return health.status === 'ok' ? 'ready' : 'database-down';
  } catch {
    return 'unreachable';
  }
}

export function useHealth() {
  const [status, setStatus] = useState<ServerStatus>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchStatus(controller.signal).then((next) => {
      if (!controller.signal.aborted) setStatus(next);
    });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setStatus('checking');
    setAttempt((n) => n + 1);
  }, []);

  return { status, retry };
}
