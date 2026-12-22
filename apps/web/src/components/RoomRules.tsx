import type { AuctionConfig } from '@auction/shared';
import { formatCredits } from './ui.tsx';

/** The room's settings in words, shown before joining and in the lobby. */
export function RoomRules({
  config,
  category,
}: {
  config: AuctionConfig;
  category: string | null;
}) {
  const { antiSniping, minParticipants: min, maxParticipants: max } = config;
  const rows = [
    ['Items', `${config.itemCount} from ${category ?? 'all categories'}`],
    ['Budget', formatCredits(config.startingBudget)],
    ['Time per item', `${config.timerSeconds} seconds`],
    ['Smallest raise', formatCredits(config.defaultBidIncrement)],
    ['Lowest starting price', formatCredits(config.minimumStartingPrice)],
    [
      'Late bids',
      antiSniping.enabled
        ? `In the last ${antiSniping.triggerWindowSeconds} seconds, add ${antiSniping.extensionSeconds} seconds (at most ${antiSniping.maxTotalExtensionSeconds} per item)`
        : 'No extra time',
    ],
    ['Players', min === max ? `${min}` : `${min} to ${max}`],
    ['Chat', config.allowChat ? 'On' : 'Off'],
    ['Spectators', config.allowSpectators ? 'Can watch once it starts' : 'Not allowed'],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
