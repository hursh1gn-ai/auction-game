import { overviewSchema } from '@auction/shared';
import { Link } from 'react-router';
import { formatNumber, PageTitle } from '../../components/ui.tsx';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

function formatUptime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours >= 48 ? `${Math.floor(hours / 24)} days` : `${hours} h ${minutes} min`;
}

export function OverviewPage() {
  const query = useStaffQuery('overview', overviewSchema, 10_000);
  if (!query.data) return <Waiting query={query} />;
  const { data } = query;
  const figures: [string, string, string?][] = [
    ['Open reports', formatNumber(data.openReports), '/admin/reports'],
    ['Running auctions', formatNumber(data.runningMatches), '/admin/rooms'],
    ['Open lobbies', formatNumber(data.openLobbies), '/admin/rooms'],
    ['Players seen in 15 minutes', formatNumber(data.recentPlayers), '/admin/players'],
    ['Live connections', formatNumber(data.connections)],
    ['Server running for', formatUptime(data.uptimeSeconds)],
  ];
  return (
    <div className="space-y-5">
      <PageTitle tab="Staff tools">Overview</PageTitle>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {figures.map(([label, value, to]) => (
          <div key={label} className="panel flex flex-col-reverse justify-end p-4">
            <dt className="text-muted">
              {to ? (
                <Link to={to} className="underline underline-offset-4 hover:text-text">
                  {label}
                </Link>
              ) : (
                label
              )}
            </dt>
            <dd className="font-display text-4xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">
        Errors are written to the server’s log, which is not shown here.
      </p>
    </div>
  );
}
