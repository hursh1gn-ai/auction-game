import {
  type AvatarKey,
  avatarKeys,
  DISPLAY_NAME_COOLDOWN_DAYS,
  displayNameSchema,
  meSchema,
} from '@auction/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api, meQuery } from '../api.ts';
import { Avatar } from '../components/Avatar.tsx';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { formatDate, messageFor, Notice, PageTitle, textLink } from '../components/ui.tsx';
import { Link } from 'react-router';
import { useMe } from '../useMe.ts';

const displayNameForm = z.object({ displayName: displayNameSchema });

export function ProfilePage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (changes: { displayName?: string; avatarKey?: AvatarKey }) =>
      api('/me', meSchema, { method: 'PATCH', body: changes }),
    onSuccess: (next) => queryClient.setQueryData(meQuery.queryKey, next),
  });
  const saveAvatar = (avatarKey: AvatarKey) => save.mutate({ avatarKey });
  const avatarFailed = save.isError && save.variables.avatarKey !== undefined;
  const lockedUntil = me.displayNameLockedUntil;

  return (
    <div className="max-w-2xl space-y-8">
      <PageTitle tab="Profile">Your profile</PageTitle>

      <section className="panel space-y-5 p-5 sm:p-6">
        <h2 className="text-3xl">What other players see</h2>
        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Avatar</legend>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
            {avatarKeys.map((key) => (
              <label
                key={key}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-transparent p-1.5 text-sm text-muted capitalize has-checked:border-accent has-checked:text-text has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-strong"
              >
                <input
                  type="radio"
                  name="avatar"
                  value={key}
                  checked={me.avatarKey === key}
                  onChange={() => saveAvatar(key)}
                  className="sr-only"
                />
                <Avatar name={key} className="size-12" />
                {key}
              </label>
            ))}
          </div>
          {avatarFailed && <Notice kind="bad">{messageFor(save.error)}</Notice>}
        </fieldset>
        <FieldsForm
          schema={displayNameForm}
          fields={[
            {
              name: 'displayName',
              label: 'Display name',
              autoComplete: 'nickname',
              defaultValue: me.displayName,
              hint: lockedUntil
                ? `You can change this again on ${formatDate(lockedUntil)}.`
                : `You can change this once every ${DISPLAY_NAME_COOLDOWN_DAYS} days.`,
            },
          ]}
          submitLabel="Save display name"
          busyLabel="Saving…"
          success="Saved."
          onSubmit={async (values) => {
            await save.mutateAsync(values);
          }}
        />
      </section>

      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-3xl">Account</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-muted">Username</dt>
          <dd className="min-w-0 break-words">@{me.username}</dd>
          <dt className="text-muted">Email</dt>
          <dd className="min-w-0 break-words">{me.email}</dd>
          <dt className="text-muted">Joined</dt>
          <dd>{formatDate(me.createdAt)}</dd>
        </dl>
        <p className="text-sm text-muted">Only you can see your email address.</p>
      </section>

      <section className="panel space-y-3 p-5 sm:p-6">
        <h2 className="text-3xl">History</h2>
        <ul className="space-y-1">
          {me.role !== 'PLAYER' && (
            <li>
              <Link to="/admin" className={`${textLink} inline-flex min-h-11 items-center`}>
                Staff tools
              </Link>
            </li>
          )}
          <li>
            <Link to="/matches" className={`${textLink} inline-flex min-h-11 items-center`}>
              Your matches
            </Link>
          </li>
          <li>
            <Link to="/credits" className={`${textLink} inline-flex min-h-11 items-center`}>
              Your credit history
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
