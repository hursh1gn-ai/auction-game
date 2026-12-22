import {
  type StaffUser,
  staffUserDetailSchema,
  staffUsersSchema,
  type UserRole,
} from '@auction/shared';
import { Link, useParams, useSearchParams } from 'react-router';
import { Pager } from '../../components/Pager.tsx';
import { MuteIcon, ShieldIcon, StopIcon } from '../../components/icons.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { StaffAction } from '../../components/StaffAction.tsx';
import { formatDate, formatTime, PageTitle } from '../../components/ui.tsx';
import { pageFrom } from '../../pageFrom.ts';
import { useMe } from '../../useMe.ts';
import { LogList } from './LogList.tsx';
import { ReportCard } from './Reports.tsx';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

const roles: Record<UserRole, string> = {
  PLAYER: 'Player',
  MODERATOR: 'Moderator',
  ADMIN: 'Admin',
};
const statuses: Record<StaffUser['status'], string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  BANNED: 'Banned',
  PENDING_DELETION: 'Being deleted',
};

export function PlayersPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const search = params.get('search') ?? '';
  const path = `users?${new URLSearchParams({ search, page: String(page) })}`;
  const query = useStaffQuery(path, staffUsersSchema);
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle tab="Players">Players</PageTitle>
      <SearchBox
        label="Username or display name"
        value={search}
        onSearch={(text) => setParams({ search: text })}
      />
      {query.data ? (
        <>
          <p role="status" className="text-muted">
            {query.data.total === 1 ? '1 player' : `${query.data.total} players`}
          </p>
          <ul className="space-y-2">
            {query.data.rows.map((user) => (
              <li key={user.id}>
                <Link
                  to={`/admin/players/${user.id}`}
                  className="panel flex flex-wrap justify-between gap-x-4 p-4 hover:border-accent-strong"
                >
                  <span className="min-w-0 break-words">
                    <strong>{user.displayName}</strong>{' '}
                    <span className="text-muted">@{user.username}</span>
                  </span>
                  <span className={user.status === 'ACTIVE' ? 'text-muted' : 'text-gold'}>
                    {roles[user.role]}, {statuses[user.status].toLowerCase()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            label="Player pages"
            page={page}
            pageCount={query.data.pageCount}
            onChange={(next) => setParams({ search, page: String(next) })}
          />
        </>
      ) : (
        <Waiting query={query} />
      )}
    </div>
  );
}

function Actions({ user }: { user: StaffUser }) {
  const me = useMe();
  const isAdmin = me.role === 'ADMIN';
  const allowed = user.role === 'PLAYER' || (isAdmin && user.role === 'MODERATOR');
  if (!allowed || user.id === me.id) {
    return <p className="text-muted">You cannot act on this account.</p>;
  }
  const path = `users/${user.id}/actions`;
  const muted = user.chatMutedUntil !== null;
  const name = user.displayName;
  return (
    <div className="flex flex-wrap gap-2">
      {muted ? (
        <StaffAction
          label="Unmute"
          title={`Unmute ${name}?`}
          path={path}
          body={{ action: 'unmute' }}
        />
      ) : (
        <>
          <StaffAction
            label="Mute for 1 day"
            icon={<MuteIcon className="size-5 text-neon" />}
            title={`Mute ${name}?`}
            path={path}
            body={{ action: 'mute', hours: 24 }}
          >
            They can play, but not write in any chat.
          </StaffAction>
          <StaffAction
            label="Mute for 7 days"
            icon={<MuteIcon className="size-5 text-neon" />}
            title={`Mute ${name}?`}
            path={path}
            body={{ action: 'mute', hours: 168 }}
          >
            They can play, but not write in any chat.
          </StaffAction>
        </>
      )}
      {user.status === 'ACTIVE' && (
        <StaffAction
          label="Suspend"
          icon={<StopIcon className="size-5 text-bad" />}
          title={`Suspend ${name}?`}
          path={path}
          body={{ action: 'suspend' }}
        >
          They are signed out now and cannot sign in until someone restores the account.
        </StaffAction>
      )}
      {isAdmin && (user.status === 'ACTIVE' || user.status === 'SUSPENDED') && (
        <StaffAction
          label="Ban"
          icon={<StopIcon className="size-5 text-bad" />}
          title={`Ban ${name}?`}
          path={path}
          body={{ action: 'ban' }}
        >
          They are signed out now. Only an admin can lift a ban.
        </StaffAction>
      )}
      {(user.status === 'SUSPENDED' || (user.status === 'BANNED' && isAdmin)) && (
        <StaffAction
          label="Restore account"
          title={`Restore ${name}?`}
          path={path}
          body={{ action: 'restore' }}
        >
          They can sign in and play again.
        </StaffAction>
      )}
      {isAdmin &&
        (Object.keys(roles) as UserRole[])
          .filter((role) => role !== user.role)
          .map((role) => (
            <StaffAction
              key={role}
              label={`Make ${roles[role].toLowerCase()}`}
              icon={<ShieldIcon className="size-5 text-accent-strong" />}
              title={`Make ${name} ${role === 'ADMIN' ? 'an' : 'a'} ${roles[role].toLowerCase()}?`}
              path={path}
              body={{ action: 'set-role', role }}
            >
              {role === 'ADMIN'
                ? 'They get every staff tool. Only the command line can take this back.'
                : role === 'MODERATOR'
                  ? 'They can read reports, mute and suspend players, and inspect rooms.'
                  : 'They lose all staff tools.'}
            </StaffAction>
          ))}
    </div>
  );
}

export function PlayerPage() {
  const { id = '' } = useParams();
  const query = useStaffQuery(`users/${encodeURIComponent(id)}`, staffUserDetailSchema);
  if (!query.data) return <Waiting query={query} />;
  const { user, log, reports } = query.data;
  return (
    <div className="max-w-3xl space-y-6">
      <section className="panel space-y-4 p-5" aria-label="Account">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <PageTitle tab={user.displayName}>
              <span className="break-words">{user.displayName}</span>
            </PageTitle>
            <p className="text-muted">@{user.username}</p>
          </div>
          <p className="rounded-full bg-raised px-3 py-1 text-sm font-semibold">
            {roles[user.role]}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-muted">Account</dt>
          <dd className={user.status === 'ACTIVE' ? '' : 'text-gold'}>{statuses[user.status]}</dd>
          {user.chatMutedUntil && (
            <>
              <dt className="text-muted">Muted until</dt>
              <dd>{formatTime(user.chatMutedUntil)}</dd>
            </>
          )}
          <dt className="text-muted">Joined</dt>
          <dd>{formatDate(user.createdAt)}</dd>
          <dt className="text-muted">Last seen</dt>
          <dd>{formatTime(user.lastSeenAt)}</dd>
        </dl>
      </section>
      <Actions user={user} />
      <section className="space-y-3">
        <h2 className="text-xl">Staff actions on this account</h2>
        <LogList entries={log} />
      </section>
      <section className="space-y-3">
        <h2 className="text-xl">Reports about them</h2>
        {reports.length === 0 && <p className="text-muted">None.</p>}
        {reports.map((report) => (
          <ReportCard key={report.id} report={report} />
        ))}
      </section>
    </div>
  );
}
