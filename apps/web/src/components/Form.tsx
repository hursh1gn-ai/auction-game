import { type FormEvent, type ReactNode, useId, useState } from 'react';
import type { z } from 'zod';
import { ApiError } from '../api.ts';
import { messageFor, Notice, primaryButton } from './ui.tsx';

interface FieldProps {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  autoComplete: string;
  hint?: string;
  defaultValue?: string;
  disabled?: boolean;
}

interface FormProps<T extends z.ZodType> {
  schema: T;
  fields: FieldProps[];
  submitLabel: string;
  busyLabel: string;
  /** Values that are not typed by the player, such as a reset token. */
  extra?: Record<string, unknown>;
  onSubmit: (values: z.output<T>) => Promise<void>;
  /** Shown after a successful submission. Leave out when the page changes instead. */
  success?: string;
  children?: ReactNode;
}

/** Checks the values with the same schema as the server, then shows the server's answer. */
export function Form<T extends z.ZodType>(props: FormProps<T>) {
  const { schema, fields, submitLabel, busyLabel, extra, onSubmit, success, children } = props;
  const id = useId();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');

  function showErrors(form: HTMLFormElement, next: Record<string, string>) {
    setErrors(next);
    const first = fields.find((field) => next[field.name]);
    if (first) (form.elements.namedItem(first.name) as HTMLInputElement | null)?.focus();
    return Boolean(first);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'busy') return;
    const form = event.currentTarget;
    setErrors({});
    setFailure('');
    const result = schema.safeParse({ ...Object.fromEntries(new FormData(form)), ...extra });
    if (!result.success) {
      setState('idle');
      const next: Record<string, string> = {};
      for (const issue of result.error.issues) next[String(issue.path[0])] ??= issue.message;
      if (!showErrors(form, next)) setFailure('Some of the details are not valid.');
      return;
    }
    setState('busy');
    try {
      await onSubmit(result.data);
      setState('done');
      if (success) {
        for (const input of form.querySelectorAll<HTMLInputElement>('input[type=password]')) {
          input.value = '';
        }
      }
    } catch (error) {
      setState('idle');
      const shown = error instanceof ApiError && showErrors(form, error.fields);
      if (!shown) setFailure(messageFor(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-5">
      {fields.map(({ name, label, hint, type = 'text', ...input }) => {
        const error = errors[name];
        const describedBy = [hint && `${id}-${name}-hint`, error && `${id}-${name}-error`];
        return (
          <div key={name} className="space-y-1.5">
            <label htmlFor={`${id}-${name}`} className="block font-semibold">
              {label}
            </label>
            <input
              id={`${id}-${name}`}
              name={name}
              type={type}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy.filter(Boolean).join(' ') || undefined}
              className="min-h-11 w-full rounded-lg border border-field-line bg-ink px-3 text-base disabled:opacity-60 aria-invalid:border-bad"
              {...input}
            />
            {hint && (
              <p id={`${id}-${name}-hint`} className="text-sm text-muted">
                {hint}
              </p>
            )}
            {error && (
              <p id={`${id}-${name}-error`} className="text-sm font-medium text-bad">
                {error}
              </p>
            )}
          </div>
        );
      })}
      {children}
      {failure && <Notice kind="bad">{failure}</Notice>}
      {state === 'done' && success && <Notice kind="good">{success}</Notice>}
      <button
        type="submit"
        disabled={state === 'busy'}
        className={`${primaryButton} w-full sm:w-auto`}
      >
        {state === 'busy' ? busyLabel : submitLabel}
      </button>
    </form>
  );
}
