import type { FastifyReply, FastifyRequest } from 'fastify';
import { type Auth, CLIENT_IP_HEADER } from './auth.ts';
import { AppError } from './errors.ts';

export function toHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  headers.set(CLIENT_IP_HEADER, request.ip);
  return headers;
}

export function forwardCookies(from: Headers, reply: FastifyReply) {
  for (const cookie of from.getSetCookie()) reply.header('set-cookie', cookie);
}

/** Returns the signed-in user's ID, or throws when there is no valid session. */
export type RequireUser = (request: FastifyRequest, reply: FastifyReply) => Promise<string>;

export function createRequireUser(auth: Auth): RequireUser {
  return async (request, reply) => {
    const { response, headers } = await auth.api.getSession({
      headers: toHeaders(request),
      returnHeaders: true,
    });
    forwardCookies(headers, reply);
    if (!response) throw new AppError(401, 'NOT_SIGNED_IN', 'Sign in to continue.');
    if (response.user.status !== 'ACTIVE') {
      throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account cannot be used right now.');
    }
    return response.user.id;
  };
}
