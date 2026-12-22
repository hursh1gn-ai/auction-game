import { expect, test } from '@playwright/test';
import { expectGoodPage, signUp } from './helpers.ts';

test('visitor screens are usable and accessible', async ({ page }) => {
  for (const path of [
    '/',
    '/signin',
    '/signup',
    '/forgot-password',
    '/reset-password',
    '/rules',
    '/nope',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectGoodPage(page);
  }
});

test('member screens are usable and accessible', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await signUp(page);
  problems.length = 0; // Asking for the user before sign-up answers 401 by design.
  for (const path of [
    '/dashboard',
    '/rooms',
    '/join',
    '/matches',
    '/credits',
    '/profile',
    '/settings',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectGoodPage(page);
  }
  expect(problems).toEqual([]);
});

test('players have no list of items to browse', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: 'Catalogue' })).toHaveCount(0);
  await page.goto('/catalogue');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nothing here');
});

test('a server failure is explained and can be retried', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/me/matches?*', (route) => route.abort());
  await page.goto('/matches');
  await expect(page.getByRole('alert')).toContainText('cannot be reached', { timeout: 10_000 });
  await page.unroute('**/api/me/matches?*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
