import { loadConfig } from '@auction/server/config';
import { describe, expect, it } from 'vitest';

const DATABASE_URL = 'postgresql://user:hunter2@localhost:5432/auction';

describe('loadConfig', () => {
  it('applies local defaults', () => {
    expect(loadConfig({ DATABASE_URL })).toMatchObject({ NODE_ENV: 'development', PORT: 4000 });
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
    const env = { NODE_ENV: 'production', DATABASE_URL };
    expect(() => loadConfig({ ...env, APP_URL: 'http://game.example' })).toThrow('https');
    expect(loadConfig({ ...env, APP_URL: 'https://game.example' }).NODE_ENV).toBe('production');
  });
});
