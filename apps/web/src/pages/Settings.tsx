import { blockListSchema, changePasswordSchema, meSchema } from '@auction/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isPersonal, meQuery, post } from '../api.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import {
  Failure,
  Loading,
  messageFor,
  Notice,
  PageTitle,
  secondaryButton,
} from '../components/ui.tsx';
import { useMe } from '../useMe.ts';

export function SettingsPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const saveSettings = useMutation({
    mutationFn: (settings: typeof me.settings) =>
      api('/me/settings', meSchema, { method: 'PUT', body: settings }),
    onSuccess: (next) => queryClient.setQueryData(meQuery.queryKey, next),
  });
  const blocks = useQuery({
    queryKey: ['me', 'blocks'],
    queryFn: ({ signal }) => api('/me/blocks', blockListSchema, { signal }),
  });
  const unblock = useMutation({
    mutationFn: (userId: string) =>
      api('/me/blocks', blockListSchema, { method: 'POST', body: { userId, blocked: false } }),
    onSuccess: (list) => queryClient.setQueryData(['me', 'blocks'], list),
  });
  const signOut = useMutation({
    mutationFn: () => post('/auth/sign-out'),
    onSuccess: () => {
      queryClient.setQueryData(meQuery.queryKey, null);
      // Leaves nothing behind for the next person who uses this device.
      queryClient.removeQueries({ predicate: isPersonal });
    },
  });

  return (
    <div className="max-w-2xl space-y-8">
      <PageTitle tab="Settings">Settings</PageTitle>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Display</h2>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={me.settings.reducedMotion}
            disabled={saveSettings.isPending}
            onChange={(event) => saveSettings.mutate({ reducedMotion: event.target.checked })}
            className="size-5 accent-accent"
          />
          <span>
            <span className="block font-semibold">Reduce motion</span>
            <span className="text-sm text-muted">
              Turns off animations, even if your device allows them.
            </span>
          </span>
        </label>
        {saveSettings.isError && <Notice kind="bad">{messageFor(saveSettings.error)}</Notice>}
      </section>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Blocked players</h2>
        <p className="text-muted">
          You do not see their chat messages. To block someone, open the options next to their name
          in a room.
        </p>
        {blocks.data ? (
          blocks.data.blocked.length > 0 ? (
            <ul className="divide-y divide-line">
              {blocks.data.blocked.map(({ userId, displayName, username }) => (
                <li key={userId} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    {displayName} <span className="text-muted">@{username}</span>
                  </span>
                  <button
                    type="button"
                    className={secondaryButton}
                    aria-label={`Unblock ${displayName}`}
                    disabled={unblock.isPending}
                    onClick={() => unblock.mutate(userId)}
                  >
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>You have not blocked anyone.</p>
          )
        ) : blocks.isError ? (
          <Failure error={blocks.error} onRetry={() => void blocks.refetch()} />
        ) : (
          <Loading label="Loading" />
        )}
        {unblock.isError && <Notice kind="bad">{messageFor(unblock.error)}</Notice>}
      </section>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Change password</h2>
        <FieldsForm
          schema={changePasswordSchema}
          fields={[
            {
              name: 'currentPassword',
              label: 'Current password',
              type: 'password',
              autoComplete: 'current-password',
            },
            {
              name: 'newPassword',
              label: 'New password',
              type: 'password',
              autoComplete: 'new-password',
              hint: 'At least 10 characters. Your other devices will be signed out.',
            },
          ]}
          submitLabel="Change password"
          busyLabel="Changing…"
          success="Password changed. Your other devices are signed out."
          onSubmit={async (values) => {
            await post('/auth/change-password', values);
          }}
        />
      </section>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Sign out</h2>
        <button
          type="button"
          className={secondaryButton}
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          {signOut.isPending ? 'Signing out…' : 'Sign out of this device'}
        </button>
        {signOut.isError && <Notice kind="bad">{messageFor(signOut.error)}</Notice>}
      </section>
    </div>
  );
}
