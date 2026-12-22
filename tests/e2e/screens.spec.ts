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
    '/catalogue',
    '/catalogue/ferrari-f40',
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

test('browse, search, filter and open an item', async ({ page }) => {
  await signUp(page);
  await page.getByRole('link', { name: 'Catalogue', exact: true }).click();
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(8);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();

  await page.getByRole('searchbox').fill('italy');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('2 items matching “italy”')).toBeVisible();
  await page.getByLabel('Category').selectOption({ label: 'Cars (6)' });
  await expect(cards).toHaveCount(1);
  await page.goBack();
  await expect(cards).toHaveCount(2);

  await page.getByRole('link', { name: /Ferrari F40/ }).click();
  await expect(page.getByText('9,500 credits')).toBeVisible();
  await page.goto('/catalogue?search=zzz');
  await expect(page.getByText('Nothing to show here.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(cards).toHaveCount(8);
});

test('a server failure is explained and can be retried', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/catalogue?*', (route) => route.abort());
  await page.goto('/catalogue');
  await expect(page.getByRole('alert')).toContainText('cannot be reached', { timeout: 10_000 });
  await page.unroute('**/api/catalogue?*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('24 items')).toBeVisible();
});
