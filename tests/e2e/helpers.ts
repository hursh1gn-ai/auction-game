import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { AxeBuilder } from '@axe-core/playwright';
import { type Browser, expect, type Page } from '@playwright/test';
import { databaseUrlFile } from './environment.ts';

export const password = 'correct horse battery';

export async function signUp(page: Page) {
  const username = `player_${randomBytes(4).toString('hex')}`;
  const email = `${username}@example.com`;
  // Each test acts as its own network address, so tests do not use up each other's rate limits.
  const [a, b, c] = randomBytes(3);
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${a}.${b}.${c}` });
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: `Hello, ${username}` })).toBeVisible();
  return { username, email };
}

export async function signIn(page: Page, email: string, secret: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(secret);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Checks accessibility rules, sideways scrolling and the size of touch targets. */
export async function expectGoodPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  const { overflow, small } = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...document.querySelectorAll('button, input:not(.sr-only), select')]
      .filter((e) => {
        // Tapping a label also works, so small ticks and dots count with their label.
        const target = e.matches('[type=checkbox], [type=radio]') ? e.closest('label') : e;
        const { width, height } = (target ?? e).getBoundingClientRect();
        return width > 0 && height < 44;
      })
      .map((e) => e.outerHTML.slice(0, 80)),
  }));
  expect(overflow).toBe(0);
  expect(small).toEqual([]);
}

/** A separate browser with its own cookies, like another person's device. */
export async function newPlayer(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  return { page, ...(await signUp(page)) };
}

/** Fills in the form, with other values for the fields named in `numbers`. */
export async function createRoom(
  page: Page,
  name: string,
  visibility: 'Private' | 'Public' = 'Private',
  numbers: Record<string, string> = {},
) {
  await page.goto('/rooms/new');
  await page.getByLabel('Room name').fill(name);
  await page.getByRole('radio', { name: visibility }).check();
  for (const [label, value] of Object.entries(numbers)) {
    await page.getByLabel(label).fill(value);
  }
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  const code = await page.getByText(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/).textContent();
  return code ?? '';
}

/** Lets a test cut the live connection to the real server, and refuse new ones until restored. */
export async function controlLiveConnection(page: Page) {
  let blocked = false;
  const open: { close: () => Promise<void> }[] = [];
  await page.routeWebSocket(/live-socket/, (socket) => {
    if (blocked) return void socket.close();
    const server = socket.connectToServer();
    open.push({ close: async () => void (await Promise.all([socket.close(), server.close()])) });
  });
  return {
    cut: async () => {
      blocked = true;
      await Promise.all(open.splice(0).map((connection) => connection.close()));
    },
    restore: () => {
      blocked = false;
    },
  };
}

/** Uses the real command line, which is how the first admin is made. */
export async function setRole(username: string, role: 'moderator' | 'admin') {
  const env = { ...process.env, DATABASE_URL: await readFile(databaseUrlFile, 'utf8') };
  await promisify(execFile)(process.execPath, ['database/src/set-role.ts', username, role], {
    env,
  });
}
