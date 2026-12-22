import { useState } from 'react';

/** Copies text and gives a message to show afterwards. */
export function useCopy(whenBlocked: string) {
  const [message, setMessage] = useState('');
  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(done);
    } catch {
      // Browsers block copying on pages without HTTPS, for example on a home network.
      setMessage(whenBlocked);
    }
  }
  return { message, copy };
}
