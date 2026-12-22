import { z } from 'zod';

/** For the command-line scripts. The server validates its own, larger set of variables. */
export function requireDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const result = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(env['DATABASE_URL']);
  if (!result.success) {
    console.error('DATABASE_URL is missing or is not a postgresql:// address. See .env.example.');
    process.exit(1);
  }
  return result.data;
}
