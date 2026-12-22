import {
  blockListSchema,
  type Participant,
  reportInputSchema,
  reportReasonLabels,
  reportReasons,
  type RoomView,
  roomViewSchema,
} from '@auction/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, post } from '../api.ts';
import { useMe } from '../useMe.ts';
import { Dialog } from './Dialog.tsx';
import { controlClass, Form, TextArea } from './Form.tsx';
import { messageFor, Notice, secondaryButton } from './ui.tsx';

export interface ChosenPerson {
  userId: string;
  displayName: string;
  /** Set when they were chosen from one of their chat messages. */
  message?: { id: string; text: string };
}

/** What you can do about another player: mute, block or report. */
export function PersonDialog({
  room,
  person,
  receive,
  refreshChat,
  onClose,
}: {
  room: RoomView;
  person: ChosenPerson;
  receive: (room: RoomView) => void;
  refreshChat: (withoutUserId: string) => void;
  onClose: () => void;
}) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const { userId, displayName, message } = person;
  const seat: Participant | undefined = room.participants.find((p) => p.userId === userId);
  const blocks = useQuery({
    queryKey: ['me', 'blocks'],
    queryFn: ({ signal }) => api('/me/blocks', blockListSchema, { signal }),
  });
  const isBlocked = blocks.data?.blocked.some((b) => b.userId === userId) ?? false;
  const block = useMutation({
    mutationFn: (blocked: boolean) =>
      api('/me/blocks', blockListSchema, { method: 'POST', body: { userId, blocked } }),
    onSuccess: (list) => {
      queryClient.setQueryData(['me', 'blocks'], list);
      refreshChat(userId);
    },
  });
  const mute = useMutation({
    mutationFn: (muted: boolean) =>
      api(`/rooms/${room.id}/mute`, roomViewSchema, { method: 'POST', body: { userId, muted } }),
    onSuccess: receive,
  });
  const failed = block.error ?? mute.error;

  return (
    <Dialog title={displayName} onClose={onClose}>
      {reported ? (
        <Notice kind="good">Thank you. A moderator will look at your report.</Notice>
      ) : reporting ? (
        <Form
          schema={reportInputSchema}
          read={(data) => ({
            ...Object.fromEntries(data),
            roomId: room.id,
            userId,
            ...(message && { messageId: message.id }),
          })}
          submitLabel="Send report"
          busyLabel="Sending…"
          onSubmit={async (values) => {
            await post('/reports', values);
            setReported(true);
          }}
        >
          {(errors) => (
            <>
              {message && (
                <blockquote className="border-l-2 border-field-line pl-3 break-words text-muted">
                  {message.text}
                </blockquote>
              )}
              <div className="space-y-1.5">
                <label htmlFor="report-reason" className="block font-semibold">
                  What is wrong?
                </label>
                <select id="report-reason" name="reason" className={controlClass}>
                  {reportReasons.map((reason) => (
                    <option key={reason} value={reason}>
                      {reportReasonLabels[reason]}
                    </option>
                  ))}
                </select>
              </div>
              <TextArea
                name="details"
                label="Anything to add? (optional)"
                maxLength={500}
                error={errors['details']}
              />
            </>
          )}
        </Form>
      ) : (
        <div className="grid gap-3">
          {room.hostUserId === me.id && seat && room.config.allowChat && (
            <button
              type="button"
              className={secondaryButton}
              disabled={mute.isPending}
              onClick={() => mute.mutate(!seat.muted)}
            >
              {seat.muted ? 'Unmute in this room' : 'Mute for everyone in this room'}
            </button>
          )}
          <button
            type="button"
            className={secondaryButton}
            disabled={block.isPending || !blocks.data}
            onClick={() => block.mutate(!isBlocked)}
          >
            {isBlocked ? 'Unblock' : 'Block, so I do not see their messages'}
          </button>
          <button type="button" className={secondaryButton} onClick={() => setReporting(true)}>
            Report to the moderators
          </button>
        </div>
      )}
      {failed && <Notice kind="bad">{messageFor(failed)}</Notice>}
      <form method="dialog">
        <button className={secondaryButton}>Close</button>
      </form>
    </Dialog>
  );
}

export function OptionsButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Options for ${name}`}
      className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-text"
      onClick={onClick}
    >
      <span aria-hidden="true">•••</span>
    </button>
  );
}
