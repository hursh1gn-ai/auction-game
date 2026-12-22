import { type Browser, expect, type Page, test } from '@playwright/test';
import { createRoom, expectGoodPage, newPlayer, setRole } from './helpers.ts';

async function join(page: Page, code: string, button = 'Join this room') {
  await page.goto(`/join?code=${code}`);
  await page.getByRole('button', { name: 'Find room' }).click();
  await page.getByRole('button', { name: button }).click();
}
async function newRoom(browser: Browser, name: string) {
  const [host, friend] = await Promise.all([newPlayer(browser), newPlayer(browser)]);
  const code = await createRoom(host.page, name, 'Private', { 'Seconds for each item': '200' });
  await join(friend.page, code);
  await expect(friend.page.getByText('● Live')).toBeVisible();
  return { host, friend, code };
}
async function say(page: Page, text: string) {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}
const chat = (page: Page) => page.getByRole('log', { name: 'Messages' });

test('people chat, mute and block each other, and others watch', async ({ browser }) => {
  const { host, friend, code } = await newRoom(browser, 'Talkative');
  await say(friend.page, 'hello <i>there</i>');
  await expect(chat(host.page)).toContainText('hello <i>there</i>');
  await expect(friend.page.getByLabel('Message', { exact: true })).toHaveValue('');
  await expectGoodPage(host.page);

  const options = chat(host.page).getByRole('button', { name: `Options for ${friend.username}` });
  await options.click();
  await expectGoodPage(host.page);
  await host.page.getByRole('button', { name: 'Mute for everyone in this room' }).click();
  await expect(friend.page.getByText('The host muted you in this room.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Unmute in this room' }).click();
  await host.page.getByRole('button', { name: /^Block/ }).click();
  await expect(chat(host.page)).not.toContainText('hello');
  await host.page.getByRole('button', { name: 'Close', exact: true }).click();
  await say(friend.page, 'can you see this');
  await expect(chat(friend.page)).toContainText('can you see this');
  await expect(chat(host.page)).not.toContainText('can you see this');

  await friend.page.getByRole('button', { name: 'I am ready' }).click();
  await host.page.getByRole('button', { name: 'Start auction' }).click();
  await expect(friend.page.getByText(/^Item 1 of/)).toBeVisible();
  const watcher = await newPlayer(browser);
  await join(watcher.page, code, 'Watch');
  await expect(watcher.page.getByText('You are watching. Only the players can bid.')).toBeVisible();
  await expect(watcher.page.getByRole('button', { name: /^Bid/ })).toHaveCount(0);
  await expect(watcher.page.getByRole('region', { name: 'Chat' })).toHaveCount(0);
  await expect(friend.page.getByText('1 person is watching.')).toBeVisible();
  await friend.page
    .getByRole('button', { name: /^Bid [\d,]+$/ })
    .first()
    .click();
  await expect(watcher.page.getByRole('region', { name: 'Item' })).toContainText(friend.username);
  await Promise.all([expectGoodPage(watcher.page), expectGoodPage(friend.page)]);
  await watcher.page.getByRole('link', { name: 'Stop watching' }).click();
  await expect(friend.page.getByText('1 person is watching.')).toHaveCount(0, { timeout: 8_000 });

  await host.page.goto('/settings');
  await host.page.getByRole('button', { name: `Unblock ${friend.username}` }).click();
  await expect(host.page.getByText('You have not blocked anyone.')).toBeVisible();
});

test('a report reaches a moderator, who hides the message and suspends', async ({ browser }) => {
  const { host, friend } = await newRoom(browser, 'Trouble');
  const moderator = await newPlayer(browser);
  await moderator.page.goto('/admin');
  await expect(moderator.page.getByRole('heading', { level: 1 })).not.toHaveText('Overview');
  await setRole(moderator.username, 'moderator');

  await say(friend.page, 'awful words');
  await chat(host.page)
    .getByRole('button', { name: `Options for ${friend.username}` })
    .click();
  await host.page.getByRole('button', { name: 'Report to the moderators' }).click();
  await host.page.getByLabel('What is wrong?').selectOption({ label: 'Threats or hate' });
  await expectGoodPage(host.page);
  await host.page.getByRole('button', { name: 'Send report' }).click();
  await expect(host.page.getByText('A moderator will look at your report.')).toBeVisible();

  const { page } = moderator;
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Staff tools' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Items' })).toHaveCount(0);
  await expectGoodPage(page);
  await page.getByRole('link', { name: 'Reports', exact: true }).click();
  const report = page.getByRole('article', { name: `Report about ${friend.username}` });
  await expect(report).toContainText('awful words');
  await expectGoodPage(page);
  await report.getByRole('button', { name: 'Hide message' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Hide message' }).click();
  await expect(dialog.getByLabel('Reason, for the log')).toHaveAccessibleDescription(/at least 5/);
  await expectGoodPage(page);
  await dialog.getByLabel('Reason, for the log').fill('Threatening message');
  await dialog.getByRole('button', { name: 'Hide message' }).click();
  await expect(report).toContainText('(hidden)');
  await expect(chat(host.page)).not.toContainText('awful words');

  await report.getByRole('link', { name: new RegExp(friend.username) }).click();
  await page.getByRole('button', { name: 'Suspend' }).click();
  await dialog.getByLabel('Reason, for the log').fill('Threatened another player');
  await dialog.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Threatened another player')).toBeVisible();
  await expect(friend.page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expectGoodPage(page);
});

test('an admin adds an item, publishes a notice and reads the log', async ({ browser }) => {
  const { page, username } = await newPlayer(browser);
  await setRole(username, 'admin');
  const name = `Lamp ${username.slice(-6)}`;
  await page.goto('/admin/items/new');
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Curios (demo)' });
  await page.getByLabel('Starting price in credits').fill('1,250');
  await page.getByLabel('Tags').fill('light, light, brass');
  await expectGoodPage(page);
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByRole('link', { name: new RegExp(name) })).toContainText('draft');
  await page.goto(`/catalogue?search=${name}`);
  await expect(page.getByText('Nothing to show here.')).toBeVisible();

  // There is one announcement for everyone, so the phone run would replace this one.
  if (test.info().project.name === 'desktop') {
    await page.goto('/admin/announcement');
    await page.getByLabel('Message').fill('Maintenance at midnight');
    await page.getByRole('button', { name: 'Show to everyone' }).click();
    await expect(page.getByRole('region', { name: 'Showing now' })).toBeVisible();
    await expectGoodPage(page);
    await page.getByRole('button', { name: 'Stop showing it' }).click();
    await expect(page.getByRole('region', { name: 'Showing now' })).toHaveCount(0);
  }

  await page.goto('/admin/log');
  await expect(page.getByRole('listitem').filter({ hasText: `item.create ${name}` })).toContainText(
    username,
  );
  for (const path of ['rooms', 'players', 'items', 'log']) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectGoodPage(page);
  }
});
