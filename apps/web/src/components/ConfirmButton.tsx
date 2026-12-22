import { type ReactNode, useId, useRef } from 'react';
import { primaryButton, secondaryButton } from './ui.tsx';

/** A button that asks before it does something that cannot be undone. */
export function ConfirmButton(props: {
  label: string;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  disabled: boolean;
  /** The look of the first button. */
  className?: string;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className={props.className ?? secondaryButton}
        disabled={props.disabled}
        onClick={() => dialog.current?.showModal()}
      >
        {props.label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="panel m-auto max-w-sm space-y-4 p-6 text-text backdrop:bg-black/70"
      >
        <h2 id={titleId} className="text-xl">
          {props.title}
        </h2>
        <p>{props.children}</p>
        <form method="dialog" className="flex flex-wrap gap-3">
          <button className={primaryButton} onClick={props.onConfirm}>
            {props.confirmLabel}
          </button>
          <button className={secondaryButton}>{props.cancelLabel}</button>
        </form>
      </dialog>
    </>
  );
}
