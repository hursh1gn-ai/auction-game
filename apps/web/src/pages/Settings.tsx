import { changePasswordSchema, meSchema } from '@auction/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, meQuery, post } from '../api.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { messageFor, Notice, PageTitle, secondaryButton } from '../components/ui.tsx';
import { useMe } from '../useMe.ts';

export function SettingsPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const saveSettings = useMutation({
    mutationFn: (settings: typeof me.settings) =>
      api('/me/settings', meSchema, { method: 'PUT', body: settings }),
    onSuccess: (next) => queryClient.setQueryData(meQuery.queryKey, next),
  });
  const signOut = useMutation({
    mutationFn: () => post('/auth/sign-out'),
    onSuccess: () => {
      queryClient.setQueryData(meQuery.queryKey, null);
      // Leaves nothing behind for the next person who uses this device.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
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
