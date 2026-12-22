import type { BidReply, MatchView } from '@auction/shared';
import { type FormEvent, useState } from 'react';
import { controlClass } from './Form.tsx';
import { formatCredits, formatNumber, primaryButton, secondaryButton } from './ui.tsx';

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
  const raises = [minimum + increment * 5, minimum + increment * 20];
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
              ? { text: '! You have been outbid.', color: 'text-gold' }
              : { text: `You have ${formatCredits(available)} to bid.`, color: 'text-muted' };

  return (
    <div className="space-y-2">
      <p role="status" className={`font-medium ${note.color}`}>
        {note.text}
      </p>
      <div className="grid grid-cols-[2fr_1fr_1fr] gap-2">
        <button
          type="button"
          className={`${primaryButton} px-2! text-lg`}
          disabled={blocked || minimum > available}
          onClick={() => void send(minimum)}
        >
          Bid {formatNumber(minimum)}
        </button>
        {raises.map((amount) => (
          <button
            key={amount}
            type="button"
            className={`${secondaryButton} px-1!`}
            disabled={blocked || amount > available}
            aria-label={`Bid ${formatNumber(amount)}`}
            onClick={() => void send(amount)}
          >
            {formatNumber(amount)}
          </button>
        ))}
      </div>
      <form noValidate onSubmit={submit} className="grid grid-cols-[1fr_auto] gap-2">
        <input
          aria-label="Your own amount"
          placeholder="Your own amount"
          inputMode="numeric"
          autoComplete="off"
          className={controlClass}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
        />
        <button type="submit" className={secondaryButton} disabled={blocked || custom === ''}>
          Bid this amount
        </button>
      </form>
    </div>
  );
}
