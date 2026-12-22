import { type Browser, expect, type Page, test } from '@playwright/test';
import { controlLiveConnection, createRoom, expectGoodPage, newPlayer } from './helpers.ts';

async function startMatch(browser: Browser, name: string, numbers: Record<string, string>) {
  const [host, friend] = await Promise.all([newPlayer(browser), newPlayer(browser)]);
  const network = await controlLiveConnection(friend.page);
  const code = await createRoom(host.page, name, 'Private', numbers);
  await friend.page.goto(`/join?code=${code}`);
  await friend.page.getByRole('button', { name: 'Find room' }).click();
  await friend.page.getByRole('button', { name: 'Join this room' }).click();
  await friend.page.getByRole('button', { name: 'I am ready' }).click();
  await host.page.getByRole('button', { name: 'Start auction' }).click();
  for (const { page } of [host, friend]) {
    await expect(page.getByText(/^Item 1 of/)).toBeVisible();
  }
  return { host, friend, network };
}
const bidPanel = (page: Page) => page.getByRole('region', { name: 'Place a bid' });
/** The large button is the smallest bid allowed. */
const smallestBid = (page: Page) =>
  bidPanel(page).getByRole('button', { name: /^Place bid [\d,]+ CR$/ });
const item = (page: Page) => page.getByRole('region', { name: 'Item' });

test('two people play a whole match', async ({ browser }) => {
  test.setTimeout(110_000);
  const { host, friend } = await startMatch(browser, 'Two items', {
    'Seconds for each item': '12',
    'Number of items': '2',
  });
  await expect(item(friend.page)).toContainText(/\d+% of .+Worth today [\d,]+ CR/);
  await smallestBid(host.page).click();
  await expect(bidPanel(host.page)).toContainText('You have the highest bid.');
  await expect(smallestBid(host.page)).toBeDisabled();
  await expect(item(friend.page)).toContainText(host.username);
  await smallestBid(friend.page).click();
  await expect(bidPanel(host.page)).toContainText('You have been outbid.');

  await host.page.getByLabel('Your own amount').fill('5');
  await host.page.getByRole('button', { name: 'Bid this amount' }).click();
  await expect(bidPanel(host.page)).toContainText('Enter a whole number');
  await host.page.getByLabel('Your own amount').fill('70,000');
  await host.page.getByRole('button', { name: 'Bid this amount' }).click();
  await expect(item(friend.page)).toContainText('70,000');
  // The friend sees every credit that is locked, and gets their own back.
  await expect(friend.page.getByRole('region', { name: 'Your credits' })).toContainText(
    'Available100,000 CR',
  );
  await expect(host.page.getByRole('region', { name: 'Your credits' })).toContainText(
    'Available30,000 CRYour bid70,000 CR',
  );
  await Promise.all([expectGoodPage(host.page), expectGoodPage(friend.page)]);

  await expect(bidPanel(host.page)).toContainText('It is yours for 70,000 credits.', {
    timeout: 30_000,
  });
  await expect(bidPanel(friend.page)).toContainText(`${host.username} bought it`);
  await expect(host.page.getByText(/^Item 2 of 2/)).toBeVisible({ timeout: 8_000 });
  await host.page.getByRole('button', { name: 'Skip item' }).click();
  await expect(bidPanel(friend.page)).toContainText('Nobody bought this one.');

  for (const { page } of [host, friend]) {
    await expect(page.getByText(/^Market, round 1 of 5/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('region', { name: 'Market' })).toContainText(/(Good|Bad) sign/);
    await expectGoodPage(page);
  }
  await expect(friend.page.getByText('You bought nothing')).toBeVisible();
  await expect(friend.page.getByRole('button', { name: /^Sell/ })).toHaveCount(0);
  // The prices move by themselves, for both players at once.
  await expect(friend.page.getByText(/^Market, round 2 of 5/)).toBeVisible({ timeout: 20_000 });
  const shares = host.page.getByRole('region', { name: 'Your shares' });
  await shares.getByRole('button', { name: /^Sell now: .+ for [\d,]+ CR$/ }).click();
  await expect(shares).toContainText(/Sold for [\d,]+/);
  await expect(friend.page.getByText(`${host.username}, sold for`)).toBeVisible();

  for (const { page } of [host, friend]) {
    await expect(page.getByText('The auction is over.')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Paid 70,000', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/^Sold for [\d,]+\. (Profit [\d,]+|Loss [\d,]+|Even)$/),
    ).toBeVisible();
    await expect(page.getByText(/^Winner: /)).toContainText('credits in total');
    await expect(page.getByRole('heading', { name: 'Unsold' })).toBeVisible();
    await expectGoodPage(page);
  }
  await friend.page.reload();
  await expect(friend.page.getByText('Bought nothing.')).toBeVisible();

  await friend.page.getByRole('button', { name: 'Show all bids' }).click();
  const bids = friend.page.getByRole('region', { name: 'All bids' }).getByRole('listitem');
  await expect(bids).toHaveCount(3);
  await expect(bids.last()).toContainText(host.username);
  await expectGoodPage(friend.page);
  await friend.page.getByRole('link', { name: 'Your credit history' }).click();
  const entries = friend.page.getByRole('main').getByRole('listitem');
  await expect(entries).toHaveCount(3);
  await expect(entries.last()).toContainText('Starting budget');
  await expectGoodPage(friend.page);

  await friend.page.getByRole('link', { name: 'Home', exact: true }).click();
  // The page being left also links to the match.
  await expect(friend.page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  await friend.page.getByRole('link', { name: /Two items/ }).click();
  await expect(friend.page.getByText('Bought nothing.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Rematch' }).click();
  await expect(host.page.getByRole('heading', { name: 'Start the match' })).toBeVisible();
  await expect(friend.page.getByText(`${host.username} opened a rematch.`)).toBeVisible();
  await friend.page.getByRole('button', { name: 'Join the rematch' }).click();
  await expect(friend.page.getByText('12 seconds')).toBeVisible();
  await friend.page.getByRole('button', { name: 'I am ready' }).click();
  await host.page.getByRole('button', { name: 'Start auction' }).click();
  await expect(friend.page.getByText(/^Item 1 of 2/)).toBeVisible();
});

test('a match survives a lost connection, a pause and a host who leaves', async ({ browser }) => {
  const { host, friend, network } = await startMatch(browser, 'Rough night', {
    'Seconds for each item': '120',
    'Number of items': '3',
  });
  await network.cut();
  await expect(bidPanel(friend.page)).toContainText('Bidding is off until you are connected');
  await expect(smallestBid(friend.page)).toBeDisabled();
  await smallestBid(host.page).click();
  await expect(bidPanel(host.page)).toContainText('You have the highest bid.');
  network.restore();
  await expect(friend.page.getByText('● Live')).toBeVisible({ timeout: 10_000 });
  await expect(item(friend.page)).toContainText(host.username);

  await host.page.getByRole('switch', { name: 'Pause auction' }).click();
  await expect(friend.page.getByRole('timer')).toBeVisible();
  await expect(bidPanel(friend.page)).toContainText('The host paused the auction.');
  await expect(smallestBid(friend.page)).toBeDisabled();
  await host.page.getByRole('switch', { name: 'Pause auction' }).click();
  await smallestBid(friend.page).click();
  await expect(bidPanel(friend.page)).toContainText('You have the highest bid.');
  await expect(host.page.getByRole('button', { name: 'Skip item' })).toBeDisabled();

  await host.page.getByRole('button', { name: 'Leave auction' }).click();
  await expectGoodPage(host.page);
  await host.page.getByRole('dialog').getByRole('button', { name: 'Leave auction' }).click();
  await expect(host.page).toHaveURL('/dashboard');
  await expect(host.page.getByRole('link', { name: 'Create a room' })).toBeVisible();

  await friend.page.getByRole('button', { name: 'End auction' }).click();
  await friend.page.getByRole('dialog').getByRole('button', { name: 'End auction' }).click();
  await expect(friend.page.getByText(/^Item \d of 3, the last one$/)).toBeVisible();
});
