import { matchHistorySchema } from '@auction/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { MatchList } from '../components/MatchList.tsx';
import { Pager } from '../components/Pager.tsx';
import { Failure, Loading, PageTitle, textLink } from '../components/ui.tsx';
import { pageFrom } from '../pageFrom.ts';

export function MatchesPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const matches = useQuery({
    queryKey: ['me', 'matches', page],
    queryFn: ({ signal }) => api(`/me/matches?page=${page}`, matchHistorySchema, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle tab="Your matches">Your matches</PageTitle>
      {matches.data ? (
        <>
          {matches.data.rows.length > 0 ? (
            <MatchList matches={matches.data.rows} />
          ) : (
            <p className="panel p-8 text-center text-muted">
              No finished matches here.{' '}
              <Link to="/dashboard" className={textLink}>
                Play one
              </Link>
            </p>
          )}
          <Pager
            label="Match pages"
            page={page}
            pageCount={matches.data.pageCount}
            onChange={(next) => setParams({ page: String(next) })}
          />
        </>
      ) : matches.isError ? (
        <Failure error={matches.error} onRetry={() => void matches.refetch()} />
      ) : (
        <Loading label="Loading your matches" />
      )}
    </div>
  );
}
