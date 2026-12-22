import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  useState,
} from 'react';
import type { z } from 'zod';
import { ApiError } from '../api.ts';
import { messageFor, Notice, primaryButton } from './ui.tsx';

export const controlClass =
  'min-h-11 w-full rounded-lg border border-field-line bg-ink px-3 text-base disabled:opacity-60 aria-invalid:border-bad';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  name: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}

export function Field({ name, label, hint, error, id = `field-${name}`, ...input }: FieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy || undefined}
        className={controlClass}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

interface FormProps<T extends z.ZodType> {
  schema: T;
  /** Turns the form's text into the schema's input. By default each field is passed as it is. */
  read?: (data: FormData) => unknown;
  onSubmit: (values: z.output<T>) => Promise<void>;
  submitLabel: string;
  busyLabel: string;
  /** Shown after a successful submission. Leave out when the page changes instead. */
  success?: string;
  /** Receives the message for each field, keyed by field name. */
  children: (errors: Record<string, string>) => ReactNode;
}

/** Checks the values with the same schema as the server, then shows the server's answer. */
export function Form<T extends z.ZodType>(props: FormProps<T>) {
  const { schema, read = Object.fromEntries, onSubmit, submitLabel, busyLabel, success } = props;
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');

  /** Returns false when no field on the page belongs to any of the errors. */
  function showErrors(form: HTMLFormElement, next: Record<string, string>) {
    setErrors(next);
    const first = [...form.elements].find(
      (e): e is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        (e instanceof HTMLInputElement ||
          e instanceof HTMLSelectElement ||
          e instanceof HTMLTextAreaElement) &&
        Boolean(next[e.name]),
    );
    const closed = first?.closest('details');
    if (closed) closed.open = true;
    first?.focus();
    return Boolean(first);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'busy') return;
    const form = event.currentTarget;
    setErrors({});
    setFailure('');
    const result = schema.safeParse(read(new FormData(form)));
    if (!result.success) {
      setState('idle');
      const next: Record<string, string> = {};
      for (const issue of result.error.issues) next[issue.path.join('.')] ??= issue.message;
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
      {props.children(errors)}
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

/** A longer text box, with the same look and errors as Field. */
export function TextArea({
  name,
  label,
  error,
  ...input
}: { name: string; label: string; error?: string | undefined } & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'name'
>) {
  const id = `field-${name}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={3}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${controlClass} py-2`}
        {...input}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
