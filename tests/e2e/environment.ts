import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const port = 4100;
export const url = `http://127.0.0.1:${port}`;
export const outbox = join(tmpdir(), 'auction-e2e-outbox');
