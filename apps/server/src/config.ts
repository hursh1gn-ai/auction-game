import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Signs session cookies. Changing it signs everyone out. */
  AUTH_SECRET: z.string().min(32),
  /** How many reverse proxies sit in front of the server. Needed to find each player's real address. */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
});
export type Config = z.infer<typeof configSchema>;

/** Throws an error that names each bad variable but never repeats its value. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // Render names the public address itself, before anyone can know it.
  const result = configSchema.safeParse({
    ...env,
    APP_URL: env['APP_URL'] ?? env['RENDER_EXTERNAL_URL'],
  });
  if (result.success) {
    const config = result.data;
    if (config.NODE_ENV === 'production' && !config.APP_URL.startsWith('https://')) {
      throw new Error('Invalid environment variables: APP_URL must use https in production.');
    }
    if (config.NODE_ENV === 'production' && config.AUTH_SECRET.includes('local-development-only')) {
      throw new Error('Invalid environment variables: AUTH_SECRET still has its example value.');
    }
    return config;
  }
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  const details = names.map((name) => `${name} is ${env[name] ? 'invalid' : 'missing'}`);
  throw new Error(`Invalid environment variables: ${details.join(', ')}. See .env.example.`);
}
