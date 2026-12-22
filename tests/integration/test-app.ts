import { randomBytes } from 'node:crypto';
import { runMigrations } from '@auction/database';
import { buildApp } from '@auction/server/app';
import { loadConfig } from '@auction/server/config';
import { createTestDatabase } from './test-database.ts';

export interface SentMail {
  to: string;
  text: string;
}

/** The real app on a throwaway database. Emails are kept in `mails` instead of being sent. */
export async function createTestApp() {
  const { database, destroy } = await createTestDatabase();
  await runMigrations(database);
  const config = loadConfig({
    DATABASE_URL: 'postgresql://unused@localhost/unused',
    AUTH_SECRET: 'integration-test-secret-of-32-characters',
  });
  const mails: SentMail[] = [];
  const app = await buildApp({
    config,
    database,
    mailer: { send: async ({ to, text }) => void mails.push({ to, text }) },
  });
  let nextIp = 1;

  /** One browser: it keeps its cookie and has its own address, so rate limits do not overlap. */
  function createClient(ip = `10.0.${nextIp >> 8}.${nextIp++ & 255}`) {
    const cookies = new Map<string, string>();
    return {
      cookies,
      async send(
        method: 'GET' | 'POST' | 'PATCH' | 'PUT',
        url: string,
        payload?: object,
        headers: Record<string, string> = {},
      ) {
        const response = await app.inject({
          method,
          url,
          ...(payload && { payload }),
          remoteAddress: ip,
          headers: {
            origin: 'http://localhost:3000',
            cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
            ...headers,
          },
        });
        for (const { name, value, maxAge } of response.cookies) {
          if (value === '' || maxAge === 0) cookies.delete(name);
          else cookies.set(name, encodeURIComponent(value));
        }
        return { status: response.statusCode, body: response.json(), response };
      },
    };
  }

  async function signUp(overrides: Record<string, string> = {}) {
    const client = createClient();
    const username = `user_${randomBytes(5).toString('hex')}`;
    const details = {
      username,
      email: `${username}@example.com`,
      password: 'correct horse battery',
      ...overrides,
    };
    const result = await client.send('POST', '/api/auth/sign-up', details);
    return { client, details, result };
  }

  return {
    app,
    database,
    mails,
    createClient,
    signUp,
    close: async () => {
      await app.close();
      await destroy();
    },
  };
}
export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
