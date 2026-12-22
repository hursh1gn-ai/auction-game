import { randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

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
