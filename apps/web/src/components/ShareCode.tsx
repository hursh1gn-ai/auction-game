import { formatJoinCode } from '@auction/shared';
import { useCopy } from '../useCopy.ts';
import { CopyIcon, LinkIcon } from './icons.tsx';
import { secondaryButton } from './ui.tsx';

export function ShareCode({ code }: { code: string }) {
  const { message, copy } = useCopy(
    'Your browser blocked copying. Select the code to copy it by hand.',
  );
  const shown = formatJoinCode(code);
  const link = `${window.location.origin}/join?code=${shown}`;

  return (
    <div className="space-y-3">
      <h2 className="text-lg">Invite friends</h2>
      <p className="text-sm text-muted">Room code</p>
      <p className="rounded-lg border border-edge bg-raised px-2 py-3 text-center text-3xl font-bold tracking-wide text-gold select-all">
        {shown}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${secondaryButton} flex-1 px-3! whitespace-nowrap`}
          onClick={() => void copy(shown, 'Code copied.')}
        >
          <CopyIcon className="size-5" />
          Copy code
        </button>
        <button
          type="button"
          className={`${secondaryButton} flex-1 px-3! whitespace-nowrap`}
          onClick={() => void copy(link, 'Invite link copied.')}
        >
          <LinkIcon className="size-5" />
          Copy invite link
        </button>
      </div>
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
