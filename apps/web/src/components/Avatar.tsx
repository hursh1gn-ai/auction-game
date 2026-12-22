import type { AvatarKey } from '@auction/shared';

const avatars: Record<AvatarKey, { background: string; path: string }> = {
  comet: { background: '#3b2a7a', path: 'M20 12a5 5 0 1 1-8 8zM23 9l5-5M17 9l6-6M23 15l6-6' },
  crown: { background: '#7a5a14', path: 'M7 23V11l5 5 4-7 4 7 5-5v12z' },
  flame: {
    background: '#8a2f1f',
    path: 'M16 26c-10 0-10-9-4-13 0 3 3 3 3 0 0-4 2-6 4-8 0 6 6 8 5 14-1 4-4 7-8 7z',
  },
  gem: { background: '#14547a', path: 'M6 13l4-6h12l4 6-10 13zM6 13h20M12 13l4 13 4-13' },
  leaf: { background: '#1c6147', path: 'M8 24C6 12 14 7 26 7c0 12-6 19-18 17zM8 24l9-9' },
  moon: { background: '#2c3a7c', path: 'M21 6a11 11 0 1 0 5 15A10 10 0 0 1 21 6z' },
  star: { background: '#6a2a66', path: 'M16 5l3 8h8l-6 5 2 8-7-5-7 5 2-8-6-5h8z' },
  wave: { background: '#145f6b', path: 'M5 13q4-5 8 0t8 0 6-1M5 21q4-5 8 0t8 0 6-1' },
};

/** Decorative: always shown next to the player's name. */
export function Avatar({ name, className = 'size-10' }: { name: AvatarKey; className?: string }) {
  const { background, path } = avatars[name];
  return (
    <svg viewBox="0 0 32 32" className={`${className} shrink-0`} aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill={background} />
      <path
        d={path}
        fill="none"
        stroke="#eef2ff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
