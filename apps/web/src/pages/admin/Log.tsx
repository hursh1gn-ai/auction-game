import { auditLogSchema } from '@auction/shared';
import { useSearchParams } from 'react-router';
import { Pager } from '../../components/Pager.tsx';
import { PageTitle } from '../../components/ui.tsx';
import { pageFrom } from '../../pageFrom.ts';
import { LogList } from './LogList.tsx';
import { useStaffQuery } from './useStaffQuery.ts';
import { Waiting } from './Waiting.tsx';

export function LogPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const query = useStaffQuery(`log?page=${page}`, auditLogSchema);
  if (!query.data) return <Waiting query={query} />;
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle tab="Staff log">Log</PageTitle>
      <p className="text-muted">Every staff action. Nobody can change or remove an entry.</p>
      <div className="panel px-4 sm:px-5">
        <LogList entries={query.data.rows} />
      </div>
      <Pager
        label="Log pages"
        page={page}
        pageCount={query.data.pageCount}
        onChange={(next) => setParams({ page: String(next) })}
      />
    </div>
  );
}
