import { type ErrorCode, errorResponseSchema, type Me, meSchema } from '@auction/shared';
import { type Query, queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';

export class ApiError extends Error {
  readonly code: ErrorCode | 'OFFLINE';
  readonly fields: Record<string, string>;

  constructor(code: ApiError['code'], message: string, fields: Record<string, string> = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: string, { method = 'GET', body, signal }: RequestOptions) {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(signal && { signal }),
      ...(body !== undefined && {
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('OFFLINE', 'The server cannot be reached. Check your connection.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data;
  const failure = errorResponseSchema.safeParse(data);
  if (failure.success) {
    const { code, message, fields } = failure.data.error;
    throw new ApiError(code, message, fields);
  }
  throw new ApiError('OFFLINE', 'The server is not responding. Try again in a moment.');
}

export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  options: RequestOptions = {},
): Promise<z.output<T>> {
  return schema.parse(await send(path, options));
}

export const post = (path: string, body?: unknown) => send(path, { method: 'POST', body });

/** The signed-in user, or null for a visitor. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async ({ signal }): Promise<Me | null> => {
    try {
      return await api('/me', meSchema, { signal });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'NOT_SIGNED_IN') return null;
      throw error;
    }
  },
  staleTime: 60_000,
});

/** Everything cached for the signed-in person, apart from the check of who that is. */
export const isPersonal = ({ queryKey }: Pick<Query, 'queryKey'>) =>
  queryKey.length > 1 || queryKey[0] !== meQuery.queryKey[0];
