import { reasonInputSchema } from '@auction/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { post } from '../api.ts';
import { Dialog } from './Dialog.tsx';
import { Form, TextArea } from './Form.tsx';
import { secondaryButton } from './ui.tsx';

/** A staff action. It always asks for a reason, which goes into the permanent log. */
export function StaffAction({
  label,
  title,
  path,
  body,
  onDone,
  children,
}: {
  label: string;
  title: string;
  /** Below /admin. */
  path: string;
  body?: Record<string, unknown>;
  onDone?: (answer: unknown) => void;
  children?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          {children && <p>{children}</p>}
          <Form
            schema={reasonInputSchema}
            submitLabel={label}
            busyLabel="Saving…"
            onSubmit={async ({ reason }) => {
              const answer = await post(`/admin/${path}`, { ...body, reason });
              await queryClient.invalidateQueries({ queryKey: ['admin'] });
              onDone?.(answer);
              setOpen(false);
            }}
          >
            {(errors) => (
              <TextArea name="reason" label="Reason, for the log" error={errors['reason']} />
            )}
          </Form>
          <form method="dialog">
            <button className={secondaryButton}>Cancel</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
