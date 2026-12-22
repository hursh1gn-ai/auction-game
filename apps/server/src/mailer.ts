import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Mailer {
  send: (mail: { to: string; subject: string; text: string }) => Promise<void>;
}

/** Saves each email as a text file so account recovery can be tried without an email service. */
export function createOutboxMailer(folder: string): Mailer {
  return {
    send: async ({ to, subject, text }) => {
      await mkdir(folder, { recursive: true });
      const name = `${new Date().toISOString().replaceAll(':', '-')}-${randomUUID().slice(0, 8)}.txt`;
      await writeFile(join(folder, name), `To: ${to}\nSubject: ${subject}\n\n${text}\n`);
    },
  };
}
