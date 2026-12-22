import {
  avatarKeys,
  changePasswordSchema,
  type ErrorCode,
  requestResetSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from '@auction/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Auth } from '../auth.ts';
import { AppError, parseInput } from '../errors.ts';
import { createRateLimiter } from '../rate-limit.ts';
import type { Live } from '../rooms/live.ts';
import { forwardCookies, toHeaders } from '../session.ts';

type KnownError = [status: number, code: ErrorCode, message: string, field?: string];

/** Better Auth's error codes, translated into ours. Anything else becomes a general failure. */
const knownErrors: Record<string, KnownError> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: [
    409,
    'EMAIL_TAKEN',
    'An account already uses that email address.',
    'email',
  ],
  USERNAME_IS_ALREADY_TAKEN: [409, 'USERNAME_TAKEN', 'That username is taken.', 'username'],
  INVALID_EMAIL_OR_PASSWORD: [401, 'WRONG_CREDENTIALS', 'That email and password do not match.'],
  INVALID_PASSWORD: [
    400,
    'WRONG_PASSWORD',
    'Your current password is not correct.',
    'currentPassword',
  ],
  INVALID_TOKEN: [400, 'RESET_LINK_INVALID', 'This link has expired or was already used.'],
  ACCOUNT_BLOCKED: [403, 'ACCOUNT_BLOCKED', 'This account cannot be used right now.'],
  RESET_PASSWORD_DISABLED: [503, 'RESET_UNAVAILABLE', 'Password reset is not available yet.'],
  UNAUTHORIZED: [401, 'NOT_SIGNED_IN', 'Sign in to continue.'],
};

export function registerAuthRoutes(app: FastifyInstance, auth: Auth, live: Live) {
  // Better Auth limits each address. These also stop an attack on one account from many addresses.
  // They count the same whether or not the account exists, so they reveal nothing.
  const limitSignIn = createRateLimiter(20, 15 * 60_000, () =>
    app.log.warn('too many sign-in attempts for one account'),
  );
  const limitResets = createRateLimiter(5, 60 * 60_000);

  /**
   * Passes validated input to Better Auth over its HTTP handler, which applies its rate limits and
   * origin checks. Only the paths used below are reachable, and session tokens in its answers are
   * dropped so that they exist only in the cookie.
   */
  async function callAuth(
    request: FastifyRequest,
    reply: FastifyReply,
    path: string,
    body: Record<string, unknown> = {},
    isRetry = false,
  ): Promise<{ ok: true }> {
    const headers = toHeaders(request);
    headers.set('content-type', 'application/json');
    headers.delete('content-length');
    const response = await auth.handler(
      new Request(`${auth.options.baseURL}/api/auth${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      }),
    );
    if (response.ok) {
      forwardCookies(response.headers, reply);
      return { ok: true };
    }
    if (response.status === 429) {
      reply.header('retry-after', response.headers.get('x-retry-after') ?? '60');
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many attempts. Wait a few minutes and try again.',
      );
    }
    const { code } = (await response.json().catch(() => ({}))) as { code?: string };
    // Usually someone took the same name or email a moment earlier. A second try finds out which.
    if (code === 'FAILED_TO_CREATE_USER' && !isRetry) {
      return callAuth(request, reply, path, body, true);
    }
    const known = knownErrors[code ?? ''];
    if (!known) {
      throw new Error(`Unexpected answer from Better Auth: ${response.status} ${code} at ${path}`);
    }
    const [status, ourCode, message, field] = known;
    throw new AppError(status, ourCode, message, field ? { [field]: message } : undefined);
  }

  app.post('/api/auth/sign-up', (request, reply) => {
    const { username, email, password } = parseInput(signUpSchema, request.body);
    const image = avatarKeys[Math.floor(Math.random() * avatarKeys.length)];
    return callAuth(request, reply, '/sign-up/email', {
      username,
      name: username,
      email,
      password,
      image,
    });
  });
  app.post('/api/auth/sign-in', async (request, reply) => {
    const input = parseInput(signInSchema, request.body);
    limitSignIn(input.email);
    return callAuth(request, reply, '/sign-in/email', input);
  });
  app.post('/api/auth/sign-out', async (request, reply) => {
    const session = await auth.api.getSession({ headers: toHeaders(request) });
    const result = await callAuth(request, reply, '/sign-out');
    if (session) live.disconnectUser(session.user.id);
    return result;
  });
  app.post('/api/auth/request-password-reset', async (request, reply) => {
    const input = parseInput(requestResetSchema, request.body);
    limitResets(input.email);
    return callAuth(request, reply, '/request-password-reset', input);
  });
  app.post('/api/auth/reset-password', (request, reply) =>
    callAuth(request, reply, '/reset-password', parseInput(resetPasswordSchema, request.body)),
  );
  app.post('/api/auth/change-password', async (request, reply) => {
    const input = parseInput(changePasswordSchema, request.body);
    const session = await auth.api.getSession({ headers: toHeaders(request) });
    const result = await callAuth(request, reply, '/change-password', {
      ...input,
      revokeOtherSessions: true,
    });
    // This browser has a new session and reconnects. The others cannot.
    if (session) live.disconnectUser(session.user.id);
    return result;
  });
}
