import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { outbox } from './environment.ts';
import { password, signIn, signUp } from './helpers.ts';

async function resetLinkFor(email: string) {
  for (const name of await readdir(outbox)) {
    const mail = await readFile(join(outbox, name), 'utf8');
    if (mail.includes(`To: ${email}`)) return /http\S+/.exec(mail)?.[0] ?? '';
  }
  throw new Error(`No email for ${email}`);
}

test('create an account, sign out, reset the password and sign in again', async ({ page }) => {
  const { email } = await signUp(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out of this device' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  // The page being left also has an email field.
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();

  await page.goto(await resetLinkFor(email));
  await expect(page).toHaveURL('/reset-password');
  await page.getByLabel('New password').fill('a brand new password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByRole('link', { name: 'Sign in with your new password' }).click();

  await signIn(page, email, password);
  await expect(page.getByRole('alert')).toContainText('do not match');
  await signIn(page, email, 'a brand new password');
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
});

test('a visitor returns to the page they asked for, but never to another site', async ({
  page,
}) => {
  const { email } = await signUp(page);
  await page.context().clearCookies();
  await page.goto('/catalogue?tag=night');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(page, email, password);
  await expect(page).toHaveURL('/catalogue?tag=night');

  for (const next of ['//evil.example', '/\\evil.example', 'https://evil.example']) {
    await page.goto(`/signin?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL('/dashboard');
  }
});

test('forms explain mistakes and move to the first one', async ({ page }) => {
  await page.goto('/signup');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Username')).toBeFocused();
  await expect(page.getByLabel('Username')).toHaveAccessibleDescription(/at least 3 characters/);
  await page.goto('/reset-password');
  await expect(page.getByRole('alert')).toContainText('incomplete');
});

test('profile and settings changes survive a reload', async ({ page }) => {
  await signUp(page);
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByText('gem', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'gem' })).toBeChecked();
  await page.getByLabel('Display name').fill('Zoë');
  await page.getByRole('button', { name: 'Save display name' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByLabel('Display name').fill('Someone Else');
  await page.getByRole('button', { name: 'Save display name' }).click();
  await expect(page.getByText('once every 7 days')).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Reduce motion/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Reduce motion/ })).toBeChecked();
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByLabel('Display name')).toHaveValue('Zoë');
  await expect(page.getByRole('radio', { name: 'gem' })).toBeChecked();
});
