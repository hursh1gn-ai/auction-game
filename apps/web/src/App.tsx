import { type ServerStatus, useHealth } from './useHealth.ts';

const statusText: Record<ServerStatus, { icon: string; text: string; color: string }> = {
  checking: { icon: '…', text: 'Checking the server', color: 'text-muted' },
  ready: { icon: '✓', text: 'Server and database are running', color: 'text-good' },
  'database-down': {
    icon: '!',
    text: 'The server is running, but it cannot reach the database',
    color: 'text-bad',
  },
  unreachable: { icon: '!', text: 'The server is not responding', color: 'text-bad' },
};

export function App() {
  const { status, retry } = useHealth();
  const { icon, text, color } = statusText[status];

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-5 py-12">
      <header className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Outbid your friends, live.
        </h1>
        <p className="max-w-prose text-lg text-muted">
          A multiplayer auction game played with fictional credits. Accounts, rooms and bidding are
          still being built and are not available yet.
        </p>
      </header>
      <section
        aria-label="System status"
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-panel p-5"
      >
        <p role="status" className={`flex min-h-11 items-center gap-3 font-medium ${color}`}>
          <span aria-hidden="true">{icon}</span>
          {text}
        </p>
        {status !== 'ready' && (
          <button
            type="button"
            onClick={retry}
            disabled={status === 'checking'}
            className="min-h-11 rounded-lg bg-accent px-5 font-semibold text-ink disabled:opacity-60"
          >
            Check again
          </button>
        )}
      </section>
    </main>
  );
}
