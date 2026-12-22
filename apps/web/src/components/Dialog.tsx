import { type ReactNode, useEffect, useId, useRef } from 'react';

/** Open while it is on the page. Escape and the browser's back gesture also close it. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="panel m-auto max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] space-y-4 overflow-y-auto p-6 text-text backdrop:bg-black/70"
    >
      <h2 id={titleId} className="text-3xl break-words">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
