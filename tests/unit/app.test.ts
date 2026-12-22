import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase } from '@auction/database';
import { buildApp } from '@auction/server/app';
import { loadConfig } from '@auction/server/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const config = loadConfig({
  DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none',
  AUTH_SECRET: 'unit-test-secret-of-at-least-32-characters',
});
// Nothing listens on port 1, so this database is really unreachable.
const down = createDatabase(config.DATABASE_URL);
const up = { ...down, ping: async () => {} };

let webRoot: string;
beforeAll(async () => {
  webRoot = await mkdtemp(join(tmpdir(), 'auction-web-'));
  await writeFile(join(webRoot, 'index.html'), '<title>Auction game</title>');
});
afterAll(() => rm(webRoot, { recursive: true }));

describe('health', () => {
  it('reports a working database', async () => {
    const app = await buildApp({ config, database: up });
    const response = await app.inject('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns 503 without internal details when the database is down', async () => {
    const app = await buildApp({ config, database: down });
    const response = await app.inject('/api/health');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable', database: 'down' });
    expect((await app.inject('/api/live')).statusCode).toBe(200);
  });
});

describe('requests from other sites', () => {
  it.each([undefined, 'https://evil.example', 'null'])(
    'refuses a change from %s',
    async (origin) => {
      const app = await buildApp({ config, database: up });
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-out',
        headers: origin ? { origin } : {},
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('UNKNOWN_ORIGIN');
    },
  );
});

describe('errors and pages', () => {
  it('hides the cause of an unexpected error', async () => {
    const app = await buildApp({ config, database: up });
    app.get('/api/broken', () => {
      throw new Error('secret table name');
    });
    const response = await app.inject('/api/broken');
    expect(response.statusCode).toBe(500);
    expect(response.json().error).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(response.body).not.toContain('secret');
  });

  it('serves the web app for page addresses but not for unknown API addresses', async () => {
    const app = await buildApp({ config, database: up, webRoot });
    const headers = { accept: 'text/html' };
    const page = await app.inject({ url: '/rooms/abc', headers });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Auction game');
    const api = await app.inject({ url: '/api/nope', headers });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('NOT_FOUND');
  });

  it('forces HTTPS only when the app is served over HTTPS', async () => {
    const plain = (await (await buildApp({ config, database: up })).inject('/api/live')).headers;
    expect(plain['strict-transport-security']).toBeUndefined();
    expect(plain['content-security-policy']).not.toContain('upgrade-insecure-requests');
    const secure = (
      await (
        await buildApp({ config: { ...config, APP_URL: 'https://game.example' }, database: up })
      ).inject('/api/live')
    ).headers;
    expect(secure['strict-transport-security']).toBeDefined();
  });
});
