import {
  formatJoinCode,
  joinCodeSchema,
  type RoomPreview,
  roomPreviewSchema,
  roomViewSchema,
} from '@auction/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { api } from '../api.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { RoomRules } from '../components/RoomRules.tsx';
import {
  messageFor,
  Notice,
  PageTitle,
  primaryButton,
  secondaryButton,
} from '../components/ui.tsx';

const codeForm = z.object({ code: joinCodeSchema });

export function JoinRoomPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const linked = joinCodeSchema.safeParse(params.get('code') ?? '');
  const [found, setFound] = useState<{ code: string; preview: RoomPreview } | null>(null);
  const join = useMutation({
    mutationFn: ({ code, watch }: { code: string; watch: boolean }) =>
      api(watch ? '/rooms/watch' : '/rooms/join', roomViewSchema, {
        method: 'POST',
        body: { code },
      }),
    onSuccess: (room) => navigate(`/rooms/${room.id}`),
  });

  if (!found) {
    return (
      <div className="max-w-md space-y-6">
        <PageTitle tab="Join a room">Join a room</PageTitle>
        <div className="panel p-5 sm:p-6">
          <FieldsForm
            schema={codeForm}
            fields={[
              {
                name: 'code',
                label: 'Room code',
                autoComplete: 'off',
                autoCapitalize: 'characters',
                spellCheck: false,
                maxLength: 20,
                placeholder: 'ABCD-2345',
                defaultValue: linked.success ? formatJoinCode(linked.data) : '',
                hint: 'The host can share this with you.',
              },
            ]}
            submitLabel="Find room"
            busyLabel="Looking…"
            onSubmit={async ({ code }) => {
              const preview = await api('/rooms/preview', roomPreviewSchema, {
                method: 'POST',
                body: { code },
              });
              join.reset();
              setFound({ code, preview });
            }}
          />
        </div>
      </div>
    );
  }
  const { code, preview } = found;
  return (
    <div className="max-w-md space-y-6">
      <PageTitle tab="Join a room">
        <span className="break-words">{preview.name}</span>
      </PageTitle>
      <div className="panel space-y-5 p-5 sm:p-6">
        <p className="text-muted">
          Hosted by {preview.hostName}. {preview.participantCount} of{' '}
          {preview.config.maxParticipants} places taken.
        </p>
        <RoomRules config={preview.config} category={preview.categoryName} />
        {preview.closedTo === 'FULL' && <Notice kind="bad">This room is full.</Notice>}
        {preview.closedTo === 'STARTED' && (
          <Notice kind="bad">
            This auction has already started.{preview.canWatch && ' You can still watch it.'}
          </Notice>
        )}
        {join.isError && <Notice kind="bad">{messageFor(join.error)}</Notice>}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={(preview.closedTo !== null && !preview.canWatch) || join.isPending}
            onClick={() => join.mutate({ code, watch: preview.canWatch })}
          >
            {join.isPending ? 'Joining…' : preview.canWatch ? 'Watch' : 'Join this room'}
          </button>
          <button type="button" className={secondaryButton} onClick={() => setFound(null)}>
            Use another code
          </button>
        </div>
      </div>
    </div>
  );
}
