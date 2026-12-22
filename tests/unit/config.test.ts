import { loadConfig } from '@auction/server/config';
import { describe, expect, it } from 'vitest';

const DATABASE_URL = 'postgresql://user:hunter2@localhost:5432/auction';
const AUTH_SECRET = 'unit-test-secret-of-at-least-32-characters';

describe('loadConfig', () => {
  it('applies local defaults', () => {
    expect(loadConfig({ DATABASE_URL, AUTH_SECRET })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
    });
  });

  it('names a missing variable', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is missing');
  });

  it('names an invalid variable without repeating its value', () => {
    const load = () => loadConfig({ DATABASE_URL: 'mysql://user:hunter2@host/db', PORT: 'abc' });
    expect(load).toThrow(/PORT is invalid.*DATABASE_URL is invalid/);
    expect(load).not.toThrow(/hunter2/);
  });

  it('requires https in production', () => {
    const env = { NODE_ENV: 'production', DATABASE_URL, AUTH_SECRET };
    expect(() => loadConfig({ ...env, APP_URL: 'http://game.example' })).toThrow('https');
    expect(loadConfig({ ...env, APP_URL: 'https://game.example' }).NODE_ENV).toBe('production');
  });

  it("uses the host's own address unless one is set", () => {
    const env = { DATABASE_URL, AUTH_SECRET, RENDER_EXTERNAL_URL: 'https://a.onrender.com' };
    expect(loadConfig(env).APP_URL).toBe('https://a.onrender.com');
    expect(loadConfig({ ...env, APP_URL: 'https://game.example' }).APP_URL).toBe(
      'https://game.example',
    );
  });

  it('refuses a short secret, and the example secret in production', () => {
    expect(() => loadConfig({ DATABASE_URL, AUTH_SECRET: 'short' })).toThrow(
      'AUTH_SECRET is invalid',
    );
    const env = {
      NODE_ENV: 'production',
      APP_URL: 'https://game.example',
      DATABASE_URL,
      AUTH_SECRET: 'local-development-only-secret-replace-elsewhere',
    };
    expect(() => loadConfig(env)).toThrow('example value');
  });
});
