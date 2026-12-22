import type { ReactNode } from 'react';
import { ApiError } from '../api.ts';

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
export const primaryButton = `${buttonBase} bg-accent text-ink enabled:hover:bg-accent-strong [a&]:hover:bg-accent-strong`;
export const secondaryButton = `${buttonBase} border border-field-line bg-raised enabled:hover:border-accent-strong [a&]:hover:border-accent-strong`;
export const textLink =
  'font-semibold text-accent-strong underline decoration-1 underline-offset-4 hover:decoration-2';

/** Sets the browser tab's title and the page's main heading. */
export function PageTitle({ children, tab }: { children: ReactNode; tab: string }) {
  return (
    <>
      <title>{`${tab} · Auction game`}</title>
      <h1 className="text-4xl sm:text-5xl">{children}</h1>
    </>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="py-16 text-center text-muted">
      {label}…
    </p>
  );
}

export const messageFor = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';

export function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="panel mx-auto my-10 max-w-md space-y-4 p-6 text-center">
      <p className="font-medium">{messageFor(error)}</p>
      <button type="button" className={secondaryButton} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function Notice({ kind, children }: { kind: 'good' | 'bad'; children: ReactNode }) {
  return (
    <p
      role={kind === 'bad' ? 'alert' : 'status'}
      className={`flex gap-2 font-medium ${kind === 'bad' ? 'text-bad' : 'text-good'}`}
    >
      <span aria-hidden="true">{kind === 'bad' ? '!' : '✓'}</span>
      {children}
    </p>
  );
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });
export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

const credits = new Intl.NumberFormat('en');
export const formatNumber = (amount: number) => credits.format(amount);
export const formatCredits = (amount: number) => `${formatNumber(amount)} credits`;
