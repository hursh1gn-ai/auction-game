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
    'Bid on one item at a time',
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
    'Highest bid wins',
    'When time runs out, the leader pays their bid and owns the item. If nobody bid, it stays unsold and nobody pays.',
  ],
] as const;

export function RulesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageTitle tab="How to play">How to play</PageTitle>
      <ol className="space-y-6">
        {rules.map(([title, text], index) => (
          <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-x-3">
            <span
              aria-hidden="true"
              className="font-display text-4xl leading-none font-bold text-gold"
            >
              {index + 1}
            </span>
            <div className="space-y-1">
              <h2 className="text-2xl">{title}</h2>
              <p className="text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-muted">Hosts can change these numbers for their own room.</p>
      <p className="text-muted">
        Product and company names belong to their owners, who have no connection with this game. No
        real products are sold, and prices are made up.
      </p>
    </div>
  );
}
