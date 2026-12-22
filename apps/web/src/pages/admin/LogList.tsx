import type { AuditEntry } from '@auction/shared';
import { formatTime } from '../../components/ui.tsx';

const show = (value: unknown) =>
  value === null || value === ''
    ? 'nothing'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

/** What changed, leaving out values that stayed the same. */
function Changes({ before, after }: Pick<AuditEntry, 'before' | 'after'>) {
  const keys = Object.keys(after ?? before ?? {}).filter(
    (key) => !before || !after || JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  if (keys.length === 0) return null;
  return (
    <ul className="text-sm text-muted">
      {keys.map((key) => (
        <li key={key} className="break-words">
          {key}: {before && show(before[key])}
          {before && after && ' to '}
          {after && show(after[key])}
        </li>
      ))}
    </ul>
  );
}

export function LogList({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className="text-muted">Nothing here.</p>;
  return (
    <ol className="divide-y divide-line">
      {entries.map((entry) => (
        <li key={entry.id} className="space-y-0.5 py-3">
          <p className="break-words">
            <strong>{entry.actor ?? 'Command line'}</strong> {entry.action}{' '}
            <strong>{entry.targetName}</strong>
          </p>
          {entry.reason && <p className="break-words">{entry.reason}</p>}
          <Changes before={entry.before} after={entry.after} />
          <p className="text-sm text-muted">{formatTime(entry.createdAt)}</p>
        </li>
      ))}
    </ol>
  );
}
