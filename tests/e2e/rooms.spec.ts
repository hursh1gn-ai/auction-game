import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectGoodPage, signUp } from './helpers.ts';

/** A separate browser with its own cookies, like another person's device. */
async function newPlayer(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  return { page, ...(await signUp(page)) };
}

async function createRoom(page: Page, name: string, visibility: 'Private' | 'Public' = 'Private') {
  await page.goto('/rooms/new');
  await page.getByLabel('Room name').fill(name);
  await page.getByRole('radio', { name: visibility }).check();
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  const code = await page.getByText(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/).textContent();
  return code ?? '';
}
/** Lets a test cut the live connection to the real server, and refuse new ones until restored. */
async function controlLiveConnection(page: Page) {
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

const player = (page: Page, username: string) =>
  page.getByRole('listitem').filter({ hasText: `@${username}` });

test('two people share one live lobby', async ({ browser }) => {
  const host = await newPlayer(browser);
  const friend = await newPlayer(browser);
  const code = await createRoom(host.page, 'Friday night');
  await expect(host.page.getByText('Waiting for 1 more player.')).toBeVisible();

  await friend.page.goto(`/join?code=${code}`);
  await friend.page.getByRole('button', { name: 'Find room' }).click();
  await expect(friend.page.getByText('100,000 credits')).toBeVisible();
  await expectGoodPage(friend.page);
  await friend.page.getByRole('button', { name: 'Join this room' }).click();

  for (const { page } of [host, friend]) {
    await expect(player(page, host.username)).toContainText('Host');
    await expect(player(page, friend.username)).toContainText('Not ready');
  }
  await friend.page.getByRole('button', { name: 'I am ready' }).click();
  await expect(player(host.page, friend.username)).toContainText('Ready');
  await expect(host.page.getByText('Everyone is ready.')).toBeVisible();

  await host.page.getByRole('button', { name: 'Change settings' }).click();
  await host.page.getByLabel('Seconds for each item').fill('45');
  await host.page.getByLabel('Number of items').fill('500');
  await host.page.getByRole('button', { name: 'Save settings' }).click();
  await expect(host.page.getByLabel('Number of items')).toHaveAccessibleDescription(/1 to 50/);
  await host.page.getByLabel('Number of items').fill('12');
  await expectGoodPage(host.page);
  await host.page.getByRole('button', { name: 'Save settings' }).click();
  await expect(friend.page.getByText('45 seconds')).toBeVisible();
  await expect(player(friend.page, friend.username)).toContainText('Not ready');

  await host.page.getByRole('button', { name: 'Ask if everyone is ready' }).click();
  await expect(friend.page.getByText('The host wants to start. Are you ready?')).toBeVisible();
  await expect(host.page.getByRole('button', { name: 'Change settings' })).toBeDisabled();
  await expect(host.page.getByRole('button', { name: 'Start auction' })).toBeDisabled();
  await expectGoodPage(host.page);
  await expectGoodPage(friend.page);

  await host.page.getByRole('button', { name: `Remove ${friend.username}` }).click();
  await expect(friend.page.getByRole('alert')).toContainText('removed you');
  await expect(player(host.page, friend.username)).toHaveCount(0);
});

test('a lost connection is shown, then the lobby catches up', async ({ browser }) => {
  const host = await newPlayer(browser);
  const friend = await newPlayer(browser);
  const network = await controlLiveConnection(friend.page);
  const code = await createRoom(host.page, 'Bad signal');
  await friend.page.goto(`/join?code=${code}`);
  await friend.page.getByRole('button', { name: 'Find room' }).click();
  await friend.page.getByRole('button', { name: 'Join this room' }).click();
  await expect(friend.page.getByText('● Live')).toBeVisible();

  await network.cut();
  await expect(friend.page.getByText('Connection lost. Reconnecting…')).toBeVisible();
  await expect(friend.page.getByRole('button', { name: 'I am ready' })).toBeDisabled();
  await expect(player(host.page, friend.username)).toContainText('Offline', { timeout: 8_000 });

  await host.page.getByRole('button', { name: 'Ask if everyone is ready' }).click();
  network.restore();
  await friend.page.getByRole('button', { name: 'Reconnect now' }).click();
  await expect(friend.page.getByText('The host wants to start. Are you ready?')).toBeVisible();
  await expect(player(host.page, friend.username)).toContainText('Not ready');
});

test('public rooms can be found and joined, and the host can close them', async ({ browser }) => {
  const host = await newPlayer(browser);
  const visitor = await newPlayer(browser);
  const name = `Open table ${host.username}`;
  await createRoom(host.page, name, 'Public');
  await visitor.page.goto('/rooms');
  await expect(visitor.page.getByRole('heading', { name })).toBeVisible();
  await expectGoodPage(visitor.page);
  await visitor.page.getByRole('button', { name: `Join ${name}` }).click();
  await expect(player(visitor.page, host.username)).toBeVisible();

  await visitor.page.goto('/dashboard');
  await visitor.page.getByRole('link', { name: 'Return to your room' }).click();
  await expect(player(visitor.page, host.username)).toBeVisible();

  await host.page.getByRole('button', { name: 'Close room' }).click();
  await expectGoodPage(host.page);
  await host.page.getByRole('button', { name: 'Close room for everyone' }).click();
  await expect(host.page).toHaveURL('/dashboard');
  await expect(visitor.page.getByRole('alert')).toContainText('The host closed this room');
});

test('wrong codes and unknown rooms are explained', async ({ page }) => {
  await signUp(page);
  await page.goto('/join');
  await page.getByLabel('Room code').fill('ABCD-EFGH');
  await page.getByRole('button', { name: 'Find room' }).click();
  await expect(page.getByLabel('Room code')).toHaveAccessibleDescription(/No open room/);
  await page.goto('/rooms/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('alert')).toContainText('does not exist');
  await page.goto('/rooms/new');
  await expectGoodPage(page);
});
