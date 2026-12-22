import { randomUUID } from 'node:crypto';
import { schema } from '@auction/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t?.close());

const origin = 'http://localhost:3000';
const cookieOf = (client: ReturnType<TestApp['createClient']>) =>
  [...client.cookies].map(([name, value]) => `${name}=${value}`).join('; ');

/** Every address the server answers, read from the server itself so that none can be forgotten. */
function listRoutes() {
  const routes: { method: 'GET' | 'POST' | 'PATCH' | 'PUT'; url: string }[] = [];
  const parents: string[] = [];
  for (const line of t.app.printRoutes({ commonPrefix: false }).split('\n')) {
    const found = /^((?:[│ ] {3})*)[├└]── (\S*)(?: \((.+)\))?$/.exec(line);
    if (!found) continue;
    const depth = (found[1] ?? '').length / 4;
    parents.length = depth;
    parents.push(found[2] ?? '');
    const url = parents.join('').replaceAll(/:\w+/g, randomUUID());
    for (const method of (found[3] ?? '').split(', ')) {
      if (method === 'GET' || method === 'POST' || method === 'PATCH' || method === 'PUT') {
        if (url.startsWith('/api/')) routes.push({ method, url });
      }
    }
  }
  return routes;
}

describe('every address', () => {
  const open = ['/api/live', '/api/health'];

  it('needs a session, apart from health checks and the sign-in forms', async () => {
    const routes = listRoutes().filter(
      ({ url }) => !open.includes(url) && !url.startsWith('/api/auth/'),
    );
    expect(routes.length).toBeGreaterThan(50);
    const visitor = t.createClient();
    for (const { method, url } of routes) {
      const { status } = await visitor.send(method, url, method === 'GET' ? undefined : {});
      expect(status, `${method} ${url}`).toBe(401);
    }
  });

  it('for staff refuses players', async () => {
    const routes = listRoutes().filter(({ url }) => url.startsWith('/api/admin/'));
    expect(routes.length).toBeGreaterThan(15);
    const { client } = await t.signUp();
    for (const { method, url } of routes) {
      const { status, body } = await client.send(method, url, method === 'GET' ? undefined : {});
      expect(status, `${method} ${url}`).toBe(403);
      expect(body.error.code).toBe('STAFF_ONLY');
    }
  });

  it('refuses text the database cannot store, without failing', async () => {
    const { client } = await t.signUp();
    const room = await client.send('GET', '/api/rooms/a%00b');
    expect(room.status).toBe(400);
    const code = await client.send('POST', '/api/rooms/preview', { code: 'ABCD\u0000EFG' });
    expect(code.status).toBeGreaterThanOrEqual(400);
    expect(code.status).toBeLessThan(500);
  });
});

describe('floods', () => {
  it('against one account are stopped even when they come from many addresses', async () => {
    const { details } = await t.signUp();
    const guess = (password: string) =>
      t.createClient().send('POST', '/api/auth/sign-in', { email: details.email, password });
    for (let n = 0; n < 20; n++) expect((await guess(`guess ${n}`)).status).toBe(401);
    expect((await guess(details.password)).status).toBe(429);
  });

  it('of reset emails to one person are stopped, whether or not they have an account', async () => {
    const { details } = await t.signUp();
    for (const email of [details.email, 'nobody-here@example.com']) {
      const ask = () =>
        t.createClient().send('POST', '/api/auth/request-password-reset', { email });
      for (let n = 0; n < 5; n++) expect((await ask()).status).toBe(200);
      expect((await ask()).status).toBe(429);
    }
  });

  it('from one address are stopped before they reach the database', async () => {
    const visitor = t.createClient();
    for (let n = 0; n < 1_200; n++) await visitor.send('GET', '/api/me');
    expect((await visitor.send('GET', '/api/me')).status).toBe(429);
    // Hosts check health often, so that keeps working.
    expect((await visitor.send('GET', '/api/health')).status).toBe(200);
  });

  it('of open tabs and room requests are stopped', async () => {
    const { client } = await t.signUp();
    const connect = async () => {
      const socket = await t.openSocket(client);
      const error = await new Promise<string | null>((resolve) => {
        socket.once('connect', () => resolve(null));
        socket.once('connect_error', ({ message }) => resolve(message));
      });
      return { socket, error };
    };
    const tabs: Awaited<ReturnType<typeof connect>>[] = [];
    for (let n = 0; n < 10; n++) tabs.push(await connect());
    expect(tabs.map(({ error }) => error)).toEqual(Array(10).fill(null));
    expect((await connect()).error).toBe('TOO_MANY_TABS');

    const join = () => tabs[0]?.socket.emitWithAck('join_room', { roomId: randomUUID() });
    for (let n = 0; n < 30; n++) expect((await join()).code).toBe('ROOM_NOT_FOUND');
    expect((await join()).code).toBe('RATE_LIMITED');
    for (const { socket } of tabs) socket.disconnect();
  });
});

describe('a new password', () => {
  const closes = (socket: Awaited<ReturnType<TestApp['openSocket']>>) =>
    new Promise((resolve) => socket.once('disconnect', resolve));
  async function openTab(client: ReturnType<TestApp['createClient']>) {
    const socket = await t.openSocket(client);
    await new Promise<void>((resolve) => socket.once('connect', resolve));
    return socket;
  }

  it('cuts off live connections made with the old one at once', async () => {
    const { client, details } = await t.signUp();
    const thief = t.createClient();
    const { email, password } = details;
    await thief.send('POST', '/api/auth/sign-in', { email, password });

    const first = closes(await openTab(thief));
    const newPassword = 'another good password';
    const changed = await client.send('POST', '/api/auth/change-password', {
      currentPassword: password,
      newPassword,
    });
    expect(changed.status).toBe(200);
    await first;

    await thief.send('POST', '/api/auth/sign-in', { email, password: newPassword });
    const second = closes(await openTab(thief));
    await client.send('POST', '/api/auth/request-password-reset', { email });
    const mail = t.mails.findLast((m) => m.to === email);
    const token = decodeURIComponent(/#token=(\S+)/.exec(mail?.text ?? '')?.[1] ?? '');
    await client.send('POST', '/api/auth/reset-password', { token, newPassword: 'third password' });
    await second;
  });
});

describe('sessions', () => {
  it('use a cookie that scripts and other sites cannot use, and keep the token out of answers', async () => {
    const { result } = await t.signUp();
    const [cookie] = result.response.cookies;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(result.body).toEqual({ ok: true });
  });

  it('end when they expire', async () => {
    const { client, details } = await t.signUp();
    const { sessions, users } = schema;
    const [user] = await t.database.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, details.username));
    await t.database.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.userId, user?.id ?? ''));
    expect((await client.send('GET', '/api/me')).status).toBe(401);
    const socket = await t.openSocket(client, { origin, cookie: cookieOf(client) });
    const error = await new Promise<Error>((resolve) => socket.once('connect_error', resolve));
    expect(error.message).toBe('NOT_SIGNED_IN');
  });
});
