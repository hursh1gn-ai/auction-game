import {
  reportReasonLabels,
  reportStatuses,
  type StaffReport,
  staffReportsSchema,
} from '@auction/shared';
import { Link, useSearchParams } from 'react-router';
import { Pager } from '../../components/Pager.tsx';
import { StaffAction } from '../../components/StaffAction.tsx';
import { WarningIcon } from '../../components/icons.tsx';
import {
  formatTime,
  PageTitle,
  primaryButton,
  resolveButton,
  secondaryButton,
  textLink,
} from '../../components/ui.tsx';
import { pageFrom } from '../../pageFrom.ts';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

const labels = { OPEN: 'Open', RESOLVED: 'Resolved', DISMISSED: 'Dismissed' };

export function ReportCard({ report }: { report: StaffReport }) {
  const { target, message } = report;
  return (
    <article
      aria-label={`Report about ${target.username}`}
      className={`panel space-y-3 p-4 sm:p-5 ${report.severity === 'HIGH' && report.status === 'OPEN' ? 'border-[#8a4a63]!' : ''}`}
    >
      <div>
        <h2
          className={`flex items-center gap-2 text-lg ${report.severity === 'HIGH' ? 'text-bad' : ''}`}
        >
          <WarningIcon className="size-5" />
          {reportReasonLabels[report.reason]}
          {report.severity === 'HIGH' && ' (urgent)'}
        </h2>
        <p className="break-words text-muted">
          <Link to={`/admin/players/${target.id}`} className={textLink}>
            {target.displayName} (@{target.username})
          </Link>
          , reported by @{report.reporter} on {formatTime(report.createdAt)} in{' '}
          <Link to={`/admin/rooms/${report.roomId}`} className={textLink}>
            this room
          </Link>
        </p>
      </div>
      {message && (
        <blockquote className="rounded-lg bg-raised px-4 py-3 break-words">
          {message.text}
          {message.hidden && <span className="text-muted"> (hidden)</span>}
        </blockquote>
      )}
      {report.details && <p className="break-words">{report.details}</p>}
      {report.status === 'OPEN' ? (
        <div className="flex flex-wrap gap-2">
          {message && !message.hidden && (
            <StaffAction
              label="Hide message"
              title="Hide this message?"
              path={`messages/${message.id}/hide`}
            >
              It disappears for the players and stays here as evidence.
            </StaffAction>
          )}
          <StaffAction
            label="Resolve"
            className={resolveButton}
            title="Resolve this report?"
            path={`reports/${report.id}`}
            body={{ status: 'RESOLVED' }}
          >
            Use this after you have acted. To mute or suspend the player, open their page first.
          </StaffAction>
          <StaffAction
            label="Dismiss"
            title="Dismiss this report?"
            path={`reports/${report.id}`}
            body={{ status: 'DISMISSED' }}
          >
            Use this when no rule was broken.
          </StaffAction>
        </div>
      ) : (
        <p>
          <strong>{labels[report.status]}:</strong> {report.resolution}
        </p>
      )}
    </article>
  );
}

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const status = reportStatuses.find((s) => s === params.get('status')) ?? 'OPEN';
  const query = useStaffQuery(`reports?status=${status}&page=${page}`, staffReportsSchema, 15_000);
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle tab="Reports">Reports</PageTitle>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {reportStatuses.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === status}
            className={value === status ? primaryButton : secondaryButton}
            onClick={() => setParams({ status: value })}
          >
            {labels[value]}
            {value === status && query.data && ` (${query.data.total})`}
          </button>
        ))}
      </div>
      {query.data ? (
        <>
          {query.data.rows.length === 0 && <p className="text-muted">No reports here.</p>}
          {query.data.rows.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
          <Pager
            label="Report pages"
            page={page}
            pageCount={query.data.pageCount}
            onChange={(next) => setParams({ status, page: String(next) })}
          />
        </>
      ) : (
        <Waiting query={query} />
      )}
    </div>
  );
}
