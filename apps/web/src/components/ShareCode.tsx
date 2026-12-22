import { formatJoinCode } from '@auction/shared';
import { useState } from 'react';
import { secondaryButton } from './ui.tsx';

export function ShareCode({ code }: { code: string }) {
  const [message, setMessage] = useState('');
  const shown = formatJoinCode(code);
  const link = `${window.location.origin}/join?code=${shown}`;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(done);
    } catch {
      // Browsers block copying on pages without HTTPS, for example on a home network.
      setMessage('Your browser blocked copying. Select the code to copy it by hand.');
    }
  }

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
