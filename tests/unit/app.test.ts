import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '@auction/server/app';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const up = async () => {};
const down = async () => {
  throw new Error('connect ECONNREFUSED 10.0.0.7:5432');
};

let webRoot: string;
beforeAll(async () => {
  webRoot = await mkdtemp(join(tmpdir(), 'auction-web-'));
  await writeFile(join(webRoot, 'index.html'), '<title>Auction game</title>');
});
afterAll(() => rm(webRoot, { recursive: true }));

describe('health', () => {
  it('reports a working database', async () => {
    const app = await buildApp({ pingDatabase: up });
    const response = await app.inject('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns 503 without internal details when the database is down', async () => {
    const app = await buildApp({ pingDatabase: down });
    const response = await app.inject('/api/health');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable', database: 'down' });
    expect((await app.inject('/api/live')).statusCode).toBe(200);
  });
});

describe('errors and pages', () => {
  it('hides the cause of an unexpected error', async () => {
    const app = await buildApp({ pingDatabase: up });
    app.get('/api/broken', () => {
      throw new Error('secret table name');
    });
    const response = await app.inject('/api/broken');
    expect(response.statusCode).toBe(500);
    expect(response.json().error).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(response.body).not.toContain('secret');
  });

  it('serves the web app for page addresses but not for unknown API addresses', async () => {
    const app = await buildApp({ pingDatabase: up, webRoot });
    const headers = { accept: 'text/html' };
    const page = await app.inject({ url: '/rooms/abc', headers });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Auction game');
    const api = await app.inject({ url: '/api/nope', headers });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('NOT_FOUND');
  });

  it('forces HTTPS only when the app is served over HTTPS', async () => {
    const plain = (await (await buildApp({ pingDatabase: up })).inject('/api/live')).headers;
    expect(plain['strict-transport-security']).toBeUndefined();
    expect(plain['content-security-policy']).not.toContain('upgrade-insecure-requests');
    const secure = (await (await buildApp({ pingDatabase: up, https: true })).inject('/api/live'))
      .headers;
    expect(secure['strict-transport-security']).toBeDefined();
  });
});
