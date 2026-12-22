import type { ErrorCode } from '@auction/shared';
import type { z } from 'zod';

/** An error whose message is safe to show to the player. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly fields: Record<string, string> | undefined;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

/** Returns the validated input, or throws an error that names each bad field. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const name = issue.path.join('.');
    if (name && !fields[name]) fields[name] = issue.message;
  }
  throw new AppError(400, 'INVALID_INPUT', 'Some of the details are not valid.', fields);
}
