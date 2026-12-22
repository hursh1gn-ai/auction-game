import type { BidReply, MatchView } from '@auction/shared';
import { type FormEvent, useState } from 'react';
import { controlClass } from './Form.tsx';
import { formatCr, formatNumber, primaryButton, secondaryButton } from './ui.tsx';

/** Give it the item's id as a key, so nothing typed for one item is carried to the next. */
export function BidControls({
  match,
  increment,
  userId,
  live,
  closing,
  placeBid,
}: {
  match: MatchView;
  increment: number;
  userId: string;
  live: boolean;
  /** Time has run out here, and the server's decision is on its way. */
  closing: boolean;
  placeBid: (matchItemId: string, amount: number) => Promise<BidReply>;
}) {
  const { item } = match;
  const minimum = item.minimumNextBid;
  const available = match.players.find((p) => p.userId === userId)?.available ?? 0;
  const leading = item.bids[0]?.userId === userId;
  const outbid = !leading && item.bids.some((b) => b.userId === userId);
  const [custom, setCustom] = useState('');
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string } | null>(null);

  /** A refusal is about one moment, so it makes way for the current state after a while. */
  function refuse(message: string) {
    const next = { message };
    setRefusal(next);
    setTimeout(() => setRefusal((now) => (now === next ? null : now)), 5_000);
  }

  async function send(amount: number) {
    setSending(true);
    setRefusal(null);
    const reply = await placeBid(item.id, amount);
    setSending(false);
    if (reply.ok) setCustom('');
    else refuse(reply.message);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(custom.replaceAll(/[\s,]/g, ''));
    if (Number.isSafeInteger(amount) && amount >= minimum) return void send(amount);
    refuse(`Enter a whole number, ${formatNumber(minimum)} or more.`);
  }

  const blocked = sending || !live || closing || leading || match.pausedRemainingMs !== null;
  const base = item.bids[0]?.amount ?? item.startingPrice;
  /** About 2, 5 and 10% of what the stake is worth, in whole steps, so a few clicks get there. */
  const raises = [2, 5, 10].map((steps) => {
    const share = ((item.stake?.worth ?? 0) * steps) / 100;
    return Math.max(steps, Math.round(share / increment)) * increment;
  });
  const overpriced =
    item.stake && minimum > item.stake.worth ? ' The next bid is more than it is worth today.' : '';
  const note = refusal
    ? { text: refusal.message, color: 'text-bad' }
    : !live
      ? { text: 'Bidding is off until you are connected again.', color: 'text-gold' }
      : match.pausedRemainingMs !== null
        ? { text: 'The host paused the auction.', color: 'text-gold' }
        : leading
          ? { text: '✓ You have the highest bid.', color: 'text-good' }
          : minimum > available
            ? { text: 'The next bid is more than you have available.', color: 'text-gold' }
            : outbid
              ? { text: `! You have been outbid.${overpriced}`, color: 'text-gold' }
              : overpriced
                ? { text: overpriced.trim(), color: 'text-gold' }
                : { text: `You have ${formatCr(available)} available to bid.`, color: '' };

  return (
    <div className="space-y-2.5 md:space-y-3">
      <p role="status" className={`font-medium ${note.color}`}>
        {note.text}
      </p>
      <button
        type="button"
        className={`${primaryButton} w-full text-lg uppercase`}
        disabled={blocked || minimum > available}
        onClick={() => void send(minimum)}
      >
        Place bid {formatCr(minimum)}
      </button>
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-2 sm:grid-cols-[auto_auto_auto_minmax(0,1fr)] md:gap-3">
        {raises.map((raise, index) => (
          <button
            key={raise}
            type="button"
            className={`${secondaryButton} min-w-16 px-2! sm:min-w-20 ${index === 0 ? 'max-sm:hidden' : ''}`}
            disabled={blocked || base + raise > available}
            aria-label={`+${formatNumber(raise)}, bid ${formatCr(base + raise)}`}
            onClick={() => void send(base + raise)}
          >
            +{formatNumber(raise)}
          </button>
        ))}
        <form noValidate onSubmit={submit} className="flex">
          <input
            aria-label="Your own amount"
            placeholder="Your amount"
            inputMode="numeric"
            autoComplete="off"
            className={`${controlClass} min-w-0 rounded-r-none border-r-0`}
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Bid this amount"
            className={`${secondaryButton} rounded-l-none border-field-line! px-3!`}
            disabled={blocked || custom === ''}
          >
            Bid
          </button>
        </form>
      </div>
    </div>
  );
}
