import { schema } from '@auction/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './test-app.ts';

const { accounts, sessions, users } = schema;
let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t?.close());

const tokenFrom = (text = '') => decodeURIComponent(/#token=(\S+)/.exec(text)?.[1] ?? '');

describe('sign-up', () => {
  it('creates an account, signs in and keeps the session out of reach of scripts', async () => {
    const { client, details, result } = await t.signUp();
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true });
    const cookie = result.response.headers['set-cookie']?.toString();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const me = await client.send('GET', '/api/me');
    expect(me.body).toMatchObject({ username: details.username, email: details.email });
    expect(me.body.id).toMatch(/^[0-9a-f-]{36}$/);

    const [account] = await t.database.db
      .select()
      .from(accounts)
      .where(eq(accounts.userId, me.body.id));
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(details.password);
  });

  it('treats usernames and emails that differ only in capitals as the same', async () => {
    const { details } = await t.signUp();
    const sameName = await t.signUp({ username: details.username.toUpperCase() });
    expect(sameName.result.status).toBe(409);
    expect(sameName.result.body.error).toMatchObject({
      code: 'USERNAME_TAKEN',
      fields: { username: expect.any(String) },
    });
    const sameEmail = await t.signUp({ email: details.email.toUpperCase() });
    expect(sameEmail.result.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('creates one account when the same details arrive at the same moment', async () => {
    const details = { username: 'race_winner', email: 'race@example.com' };
    const attempts = await Promise.all(Array.from({ length: 5 }, () => t.signUp(details)));
    expect(attempts.filter((a) => a.result.status === 200)).toHaveLength(1);
    for (const { result } of attempts) {
      if (result.status === 200) continue;
      expect(['EMAIL_TAKEN', 'USERNAME_TAKEN']).toContain(result.body.error.code);
    }
    const rows = await t.database.db.select().from(users).where(eq(users.username, 'race_winner'));
    expect(rows).toHaveLength(1);
  });

  it.each([
    ['a short password', { password: 'short' }, 'password'],
    ['a bad username', { username: 'no spaces' }, 'username'],
    ['a bad email', { email: 'nope' }, 'email'],
  ])('explains %s', async (_name, details, field) => {
    const { result } = await t.signUp(details);
    expect(result.status).toBe(400);
    expect(Object.keys(result.body.error.fields)).toEqual([field]);
  });

  it('refuses a self-chosen status or ID', async () => {
    const { result } = await t.signUp({ status: 'BANNED', id: 'x' });
    expect(result.status).toBe(400);
  });
});

describe('sign-in and sessions', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { details } = await t.signUp();
    const client = t.createClient();
    const signIn = (email: string) =>
      client.send('POST', '/api/auth/sign-in', { email, password: 'not the password' });
    const wrong = await signIn(details.email);
    const unknown = await signIn('nobody@example.com');
    expect(wrong.status).toBe(401);
    expect({ ...wrong.body.error, requestId: '' }).toEqual({
      ...unknown.body.error,
      requestId: '',
    });
  });

  it('ends the session on sign-out, even for a copied cookie', async () => {
    const { client } = await t.signUp();
    const copy = t.createClient();
    for (const [name, value] of client.cookies) copy.cookies.set(name, value);
    expect((await copy.send('GET', '/api/me')).status).toBe(200);
    await client.send('POST', '/api/auth/sign-out');
    expect((await copy.send('GET', '/api/me')).status).toBe(401);
  });

  it('refuses missing and altered cookies', async () => {
    const { client } = await t.signUp();
    expect((await t.createClient().send('GET', '/api/me')).body.error.code).toBe('NOT_SIGNED_IN');
    for (const [name, value] of client.cookies) client.cookies.set(name, `x${value}`);
    expect((await client.send('GET', '/api/me')).status).toBe(401);
  });

  it('blocks a suspended account at once and refuses a new sign-in', async () => {
    const { client, details } = await t.signUp();
    await t.database.db
      .update(users)
      .set({ status: 'SUSPENDED' })
      .where(eq(users.username, details.username));
    expect((await client.send('GET', '/api/me')).status).toBe(403);
    const again = await t.createClient().send('POST', '/api/auth/sign-in', {
      email: details.email,
      password: details.password,
    });
    expect(again.body.error.code).toBe('ACCOUNT_BLOCKED');
  });

  it('limits repeated sign-in attempts, and a forged address header does not help', async () => {
    const client = t.createClient();
    const attempt = (n: number) =>
      client.send(
        'POST',
        '/api/auth/sign-in',
        { email: 'target@example.com', password: `guess ${n}` },
        { 'x-forwarded-for': `1.2.3.${n}`, 'x-auction-client-ip': `1.2.3.${n}` },
      );
    for (let n = 0; n < 10; n++) expect((await attempt(n)).status).toBe(401);
    const blocked = await attempt(11);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it("does not expose Better Auth's other addresses", async () => {
    const { client } = await t.signUp();
    expect((await client.send('GET', '/api/auth/get-session')).status).toBe(404);
    expect((await client.send('POST', '/api/auth/update-user', { name: 'x' })).status).toBe(404);
  });
});

describe('passwords', () => {
  it('resets once by emailed link and signs out every device', async () => {
    const { client, details } = await t.signUp();
    const visitor = t.createClient();
    await visitor.send('POST', '/api/auth/request-password-reset', { email: details.email });
    const mail = t.mails.find((m) => m.to === details.email);
    expect(mail?.text).toContain('http://localhost:3000/reset-password#token=');
    const reset = { token: tokenFrom(mail?.text), newPassword: 'a brand new password' };

    expect((await visitor.send('POST', '/api/auth/reset-password', reset)).status).toBe(200);
    expect((await client.send('GET', '/api/me')).status).toBe(401);
    const reused = await visitor.send('POST', '/api/auth/reset-password', reset);
    expect(reused.body.error.code).toBe('RESET_LINK_INVALID');

    const signIn = (password: string) =>
      visitor.send('POST', '/api/auth/sign-in', { email: details.email, password });
    expect((await signIn(details.password)).status).toBe(401);
    expect((await signIn(reset.newPassword)).status).toBe(200);
  });

  it('does not reveal whether an email has an account', async () => {
    const { details } = await t.signUp();
    const ask = (email: string) =>
      t.createClient().send('POST', '/api/auth/request-password-reset', { email });
    const known = await ask(details.email);
    const before = t.mails.length;
    const unknown = await ask('nobody@example.com');
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(t.mails).toHaveLength(before);
  });

  it('needs the current password to change it, and keeps only this device signed in', async () => {
    const { client, details } = await t.signUp();
    const other = t.createClient();
    await other.send('POST', '/api/auth/sign-in', {
      email: details.email,
      password: details.password,
    });
    const change = (currentPassword: string) =>
      client.send('POST', '/api/auth/change-password', {
        currentPassword,
        newPassword: 'another good password',
      });
    expect((await change('wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change(details.password)).status).toBe(200);
    expect((await client.send('GET', '/api/me')).status).toBe(200);
    expect((await other.send('GET', '/api/me')).status).toBe(401);
  });

  it('needs a session to change a password', async () => {
    const result = await t.createClient().send('POST', '/api/auth/change-password', {
      currentPassword: 'correct horse battery',
      newPassword: 'another good password',
    });
    expect(result.body.error.code).toBe('NOT_SIGNED_IN');
  });
});

describe('profile', () => {
  it('changes the display name once per cooldown, and the avatar at any time', async () => {
    const { client } = await t.signUp();
    const first = await client.send('PATCH', '/api/me', { displayName: '  Zoë  ' });
    expect(first.body.displayName).toBe('Zoë');
    expect(first.body.displayNameLockedUntil).not.toBeNull();
    const second = await client.send('PATCH', '/api/me', {
      displayName: 'Someone Else',
      avatarKey: 'moon',
    });
    expect(second.body.error.code).toBe('DISPLAY_NAME_COOLDOWN');
    const avatar = await client.send('PATCH', '/api/me', { avatarKey: 'gem' });
    expect(avatar.body).toMatchObject({ displayName: 'Zoë', avatarKey: 'gem' });
  });

  it.each([
    { displayName: '<b>hi</b>' },
    { displayName: 'a\u202Eb' },
    { avatarKey: 'https://evil.example/x.png' },
    { username: 'new_name' },
    { email: 'new@example.com' },
  ])('refuses %j', async (change) => {
    const { client } = await t.signUp();
    expect((await client.send('PATCH', '/api/me', change)).status).toBe(400);
  });

  it('saves settings', async () => {
    const { client } = await t.signUp();
    await client.send('PUT', '/api/me/settings', { reducedMotion: true });
    await client.send('PUT', '/api/me/settings', { reducedMotion: true });
    expect((await client.send('GET', '/api/me')).body.settings).toEqual({ reducedMotion: true });
  });
});

it('removes sessions with their user', async () => {
  const { client } = await t.signUp();
  const { id } = (await client.send('GET', '/api/me')).body;
  await t.database.db.delete(users).where(eq(users.id, id));
  expect(await t.database.db.select().from(sessions).where(eq(sessions.userId, id))).toEqual([]);
});
