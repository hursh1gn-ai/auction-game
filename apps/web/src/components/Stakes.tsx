import { formatNumber } from './ui.tsx';

/** Says "profit" or "loss" in words, so the colour is not the only sign. */
export function Profit({ amount }: { amount: number }) {
  if (amount === 0) return <span>Even</span>;
  return (
    <span className={amount < 0 ? 'text-bad' : 'text-good'}>
      {amount < 0 ? 'Loss' : 'Profit'} {formatNumber(Math.abs(amount))}
    </span>
  );
}

/** The change since the round before, such as "▲ Up 12%". */
export function Change({ worths }: { worths: number[] }) {
  const now = worths.at(-1) ?? 0;
  const before = worths.at(-2);
  if (before === undefined) return <span className="text-muted">No change yet</span>;
  const percent = Math.round((now / before - 1) * 100);
  if (percent === 0) return <span className="text-muted">No change</span>;
  return (
    <span className={percent < 0 ? 'text-bad' : 'text-good'}>
      <span aria-hidden="true">{percent < 0 ? '▼' : '▲'} </span>
      {percent < 0 ? 'Down' : 'Up'} {Math.abs(percent)}%
    </span>
  );
}

const WIDTH = 96;
const HEIGHT = 36;
const EDGE = 5;

/** The price after each round. The dashed line is what the owner paid. */
export function PriceLine({
  worths,
  paid,
  rounds,
}: {
  worths: number[];
  paid: number;
  rounds: number;
}) {
  const all = [...worths, paid];
  const low = Math.min(...all);
  const range = Math.max(...all) - low || 1;
  const x = (round: number) => EDGE + (round / Math.max(1, rounds)) * (WIDTH - 2 * EDGE);
  const y = (amount: number) => HEIGHT - EDGE - ((amount - low) / range) * (HEIGHT - 2 * EDGE);
  const text = `Prices: ${worths.map(formatNumber).join(', ')}. Paid ${formatNumber(paid)}.`;
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={text}
      className="h-9 w-24 shrink-0 text-neon"
    >
      <title>{text}</title>
      <line
        x1="0"
        x2={WIDTH}
        y1={y(paid)}
        y2={y(paid)}
        stroke="var(--color-field-line)"
        strokeDasharray="3 3"
      />
      <polyline
        points={worths.map((worth, round) => `${x(round)},${y(worth)}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(worths.length - 1)} cy={y(worths.at(-1) ?? 0)} r="4" fill="currentColor" />
    </svg>
  );
}
