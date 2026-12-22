import { formatJoinCode } from '@auction/shared';
import { useCopy } from '../useCopy.ts';
import { secondaryButton } from './ui.tsx';

export function ShareCode({ code }: { code: string }) {
  const { message, copy } = useCopy(
    'Your browser blocked copying. Select the code to copy it by hand.',
  );
  const shown = formatJoinCode(code);
  const link = `${window.location.origin}/join?code=${shown}`;

  return (
    <div className="space-y-3">
      <p className="text-muted">Room code</p>
      <p className="font-display text-5xl font-bold tracking-wider text-gold select-all">{shown}</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={secondaryButton}
          onClick={() => void copy(shown, 'Code copied.')}
        >
          Copy code
        </button>
        <button
          type="button"
          className={secondaryButton}
          onClick={() => void copy(link, 'Invite link copied.')}
        >
          Copy invite link
        </button>
      </div>
      <p role="status" className="min-h-6 text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
