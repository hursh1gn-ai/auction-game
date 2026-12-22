import { MARKET_ROUND_MS, MARKET_ROUNDS } from '@auction/core';
import { auctionConfigSchema } from '@auction/shared';
import { PageTitle, formatCredits } from '../components/ui.tsx';

const defaults = auctionConfigSchema.parse({});
const { antiSniping } = defaults;

const rules = [
  [
    'Get your budget',
    `Everyone starts with the same amount, usually ${formatCredits(defaults.startingBudget)}. Credits are fictional and cannot be bought or cashed out.`,
  ],
  [
    'Bid on shares',
    'Each item is a part of a company, such as 6% of Nvidia. You see what it is worth today. The amount is drawn anew for each auction and is never a real share price.',
  ],
  [
    'Raise the bid',
    `The first bid must meet the starting price. Each later bid must be at least ${formatCredits(defaults.defaultBidIncrement)} higher, and you cannot outbid yourself.`,
  ],
  [
    'Watch the clock',
    `Each item is open for ${defaults.timerSeconds} seconds. A bid in the last ${antiSniping.triggerWindowSeconds} seconds adds ${antiSniping.extensionSeconds} seconds, up to ${antiSniping.maxTotalExtensionSeconds} extra seconds.`,
  ],
  [
    'Leading locks your credits',
    'While you lead, your bid is set aside. If someone outbids you, those credits come straight back.',
  ],
  [
    'Highest bid buys it',
    'When time runs out, the leader pays their bid and owns the shares. If nobody bid, it stays unsold and nobody pays.',
  ],
  [
    'Play the made-up market',
    `After the last item, all prices move ${MARKET_ROUNDS} times, every ${MARKET_ROUND_MS / 1000} seconds. Silly news hints at what comes next, and is right about 4 times in 5. Sell when you like the price, or hold on until the end.`,
  ],
  [
    'Finish with the most',
    'Shares you still hold count for their last price. The most credits left plus what your shares brought in wins the game.',
  ],
] as const;

export function RulesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageTitle tab="How to play">How to play</PageTitle>
      <ol className="space-y-6">
        {rules.map(([title, text], index) => (
          <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-x-3">
            <span aria-hidden="true" className="text-3xl leading-none font-bold text-gold">
              {index + 1}
            </span>
            <div className="space-y-1">
              <h2 className="text-lg">{title}</h2>
              <p className="text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-muted">Hosts can change these numbers for their own room.</p>
      <p className="text-muted">
        Company names and logos belong to their owners, who have no connection with this game and do
        not endorse it. All prices are made up.
      </p>
    </div>
  );
}
