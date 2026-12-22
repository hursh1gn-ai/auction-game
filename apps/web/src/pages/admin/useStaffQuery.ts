import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { api } from '../../api.ts';

/** `path` is below /admin, and is also the cache key. */
export function useStaffQuery<T extends z.ZodType>(path: string, schema: T, refetchInterval = 0) {
  return useQuery({
    queryKey: ['admin', path],
    queryFn: ({ signal }) => api(`/admin/${path}`, schema, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: refetchInterval || false,
  });
}
