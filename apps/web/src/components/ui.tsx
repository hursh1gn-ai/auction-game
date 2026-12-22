import { APP_NAME } from '@auction/shared';
import type { ReactNode } from 'react';
import { ApiError } from '../api.ts';

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
export const primaryButton = `${buttonBase} border-[#9a72ea] bg-accent text-white shadow-[0_0_1rem_#7041cb66] enabled:hover:bg-accent-hover [a&]:hover:bg-accent-hover`;
export const secondaryButton = `${buttonBase} border-edge bg-raised enabled:hover:border-accent-strong [a&]:hover:border-accent-strong`;
export const dangerButton = `${buttonBase} border-[#e8605a] bg-danger text-white enabled:hover:bg-[#b52826]`;
export const resolveButton = `${buttonBase} border-[#3da567] bg-resolve text-white enabled:hover:bg-[#1d6a3d]`;
/** For the one way into a running game. */
export const goldButton = `${buttonBase} border-[#ffe2a8] bg-linear-to-b from-[#f9c86f] to-[#d9912f] px-6! text-ink shadow-[0_0_1.25rem_#f4b55366] enabled:hover:to-[#efa945] [a&]:hover:to-[#efa945]`;
export const textLink =
  'font-semibold text-neon underline decoration-1 underline-offset-4 hover:decoration-2';
/** A small label, such as an item's category. */
export const badge =
  'inline-block rounded-md border border-[#a45fe0] bg-[#6d2fae66] px-2 py-0.5 text-xs font-semibold tracking-wide text-[#e3c6ff] uppercase';

/** Sets the browser tab's title and the page's main heading. */
export function PageTitle({ children, tab }: { children: ReactNode; tab: string }) {
  return (
    <>
      <title>{`${tab} · ${APP_NAME}`}</title>
      <h1 className="text-2xl sm:text-3xl">{children}</h1>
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
/** Short enough for buttons and lists. CR stands for credits. */
export const formatCr = (amount: number) => `${formatNumber(amount)} CR`;
export const formatCredits = (amount: number) => `${formatNumber(amount)} credits`;
