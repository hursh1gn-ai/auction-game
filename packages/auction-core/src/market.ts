/**
 * The made-up stock market. Players bid on a percentage of a company, and after the auction the
 * prices move for a few rounds. Nothing here comes from a real stock market. As in the rest of this
 * package, the caller passes in the state and the randomness, and saves the result.
 */

/** Returns a number from 0 up to but not including 1, and must be unpredictable to players. */
export type Random = () => number;

export const MARKET_ROUNDS = 5;
/** How long players have to read the news and decide before the prices move. */
export const MARKET_ROUND_MS = 15_000;

/** The size of an average company in the starter catalogue. */
const TYPICAL_SIZE = 5_700;
/** What percentage of an average company is usually sold. */
const TYPICAL_PERCENT = 8;
/** The first bid, as a share of what the stake is worth. */
const OPENING_SHARE = 0.4;

/** Keeps prices easy to read, such as 12,400 instead of 12,387. */
function roundNicely(amount: number) {
  const step = amount >= 1_000 ? 100 : amount >= 100 ? 10 : 1;
  return Math.max(1, Math.round(amount / step) * step);
}

export interface Stake {
  percent: number;
  worth: number;
  openingBid: number;
}

/**
 * Picks how much of a company is sold. The stakes of a match are together worth about as much as all
 * the players' credits, so that nobody has to overpay to get something, and one stake is never worth
 * more than a budget. A bigger company gives a smaller percentage for the same credits.
 */
export function drawStake(match: {
  size: number;
  players: number;
  itemCount: number;
  budget: number;
  minimumOpeningBid: number;
  random: Random;
}): Stake {
  const { size, players, itemCount, budget, minimumOpeningBid, random } = match;
  const share = (0.95 * players * budget) / itemCount;
  // The lowest opening bid that the host allows should still leave room for a profit.
  const typicalWorth = Math.min(0.6 * budget, Math.max(share, 3 * minimumOpeningBid));
  const onePercent = (typicalWorth * size) / (TYPICAL_SIZE * TYPICAL_PERCENT);
  const wanted = typicalWorth * (0.6 + 0.9 * random());
  const percent = Math.min(30, Math.max(1, Math.round(wanted / onePercent)));
  const worth = roundNicely(percent * onePercent);
  const openingBid = Math.min(
    budget,
    Math.max(roundNicely(worth * OPENING_SHARE), minimumOpeningBid),
  );
  return { percent, worth, openingBid };
}

export type NewsKind = 'GOOD' | 'BAD';

/** How often a price moves the way the news suggested. */
export const NEWS_IS_RIGHT = 0.8;

/** The price after one round. News makes the move bigger, and usually says which way. */
export function moveWorth(worth: number, news: NewsKind | null, random: Random) {
  let change = -0.08 + 0.17 * random();
  if (news) {
    const right = random() < NEWS_IS_RIGHT;
    const size = right ? 0.08 + 0.2 * random() : 0.04 + 0.1 * random();
    change = (news === 'GOOD') === right ? size : -size;
  }
  return Math.max(1, Math.round(worth * (1 + change)));
}

/**
 * Silly on purpose. Company names here are real, so no headline may be something that could happen,
 * or could be read as a claim about the company, its products or its people.
 */
export const headlines: Record<NewsKind, readonly string[]> = {
  GOOD: [
    'Martians land and ask the way to {company}.',
    'A friendly dragon now guards {company} and wants no pay.',
    'A wizard casts a luck spell on {company}.',
    'A time traveller returns from the year 3000 in a {company} hat.',
    'A unicorn moves in next door to {company} and tells all its friends.',
    'The Moon sends {company} a thank-you card.',
    'A talking cat says {company} is its favourite word.',
    'Elves write a song about {company}, and it has nine verses.',
    'A rainbow ends right at {company}. The pot of gold is included.',
    'Penguins vote {company} the best thing since ice.',
    'A genie spends all three wishes on {company}.',
    'Robots from the future write love poems to {company}.',
    'The Tooth Fairy starts a {company} fan club.',
    'A giant knits a scarf for {company}.',
    'The Loch Ness Monster comes up to wave a {company} flag.',
  ],
  BAD: [
    'A sleepy dragon lies down on the roof of {company}.',
    'A wizard sneezes and turns the {company} sign into a frog.',
    'Ghosts hold a noisy party above {company}.',
    'Martians mistake {company} for a car park and land on it.',
    'A time traveller borrows Tuesday from {company} and forgets to return it.',
    'A goblin hides every left shoe at {company}.',
    'The Moon stops answering messages from {company}.',
    'A talking cat says it is not speaking to {company} any more.',
    'A mummy unrolls itself all over {company}.',
    'A witch swaps Monday and Friday at {company}.',
    'A giant sits on {company} by mistake.',
    'A bridge troll now charges {company} one goat per visit.',
    'A genie mishears {company} and delivers three fishes.',
    'Gremlins teach the lifts at {company} to go sideways.',
    'A tiny black hole swallows lunchtime at {company}.',
  ],
};

export interface News<T> {
  company: T;
  kind: NewsKind;
  headline: string;
}

function drawSome<T>(from: readonly T[], amount: number, random: Random): T[] {
  const left = [...from];
  return Array.from(
    { length: Math.min(amount, left.length) },
    () => left.splice(Math.floor(random() * left.length), 1)[0] as T,
  );
}

/** News for the coming round, about a third of the given companies: at least one, at most four. */
export function drawNews<T extends { name: string }>(companies: T[], random: Random): News<T>[] {
  const amount = Math.min(4, Math.max(1, Math.round(companies.length / 3)));
  const unused = {
    GOOD: drawSome(headlines.GOOD, amount, random),
    BAD: drawSome(headlines.BAD, amount, random),
  };
  return drawSome(companies, amount, random).map((company) => {
    const kind = random() < 0.5 ? 'GOOD' : 'BAD';
    const headline = (unused[kind].pop() as string).replace('{company}', () => company.name);
    return { company, kind, headline };
  });
}
