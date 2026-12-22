import { type Ledger, ledgerSchema } from '@auction/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.ts';
import { Pager } from '../components/Pager.tsx';
import {
  Failure,
  formatNumber,
  formatTime,
  Loading,
  PageTitle,
  secondaryButton,
  textLink,
} from '../components/ui.tsx';
import { pageFrom } from '../pageFrom.ts';

const reasons: Record<Ledger['rows'][number]['type'], string> = {
  MATCH_BUDGET_GRANT: 'Starting budget',
  BID_RESERVATION: 'Set aside for your bid',
  BID_RESERVATION_RELEASE: 'Bid credits returned',
  ITEM_PURCHASE: 'Bought',
  MATCH_ADJUSTMENT: 'Correction by an admin',
  MATCH_REFUND: 'Refund',
  STAKE_SALE: 'Sold your shares',
};

export function CreditsPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFrom(params);
  const match = params.get('match');
  const query = new URLSearchParams({ page: String(page), ...(match && { matchId: match }) });
  const ledger = useQuery({
    queryKey: ['me', 'ledger', String(query)],
    queryFn: ({ signal }) => api(`/me/ledger?${query}`, ledgerSchema, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle tab="Credit history">Your credit history</PageTitle>
      <p className="text-muted">
        Every change to your fictional credits, newest first. Only you can see this list. Winning an
        item returns the credits set aside for your bid, then takes the price.
      </p>
      {match && (
        <div className="flex flex-wrap items-center gap-4">
          <p>Showing one match.</p>
          <button type="button" className={secondaryButton} onClick={() => setParams({})}>
            Show all matches
          </button>
        </div>
      )}
      {ledger.data ? (
        <>
          {ledger.data.rows.length > 0 ? (
            <ol className="panel divide-y divide-line px-4 sm:px-5" aria-busy={ledger.isFetching}>
              {ledger.data.rows.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {reasons[row.type]}
                      {row.itemName && `: ${row.itemName}`}
                    </p>
                    <p className="text-sm break-words text-muted">
                      <Link to={`/matches/${row.matchId}`} className={textLink}>
                        {row.roomName}
                      </Link>
                      , {formatTime(row.createdAt)}
                    </p>
                  </div>
                  <p
                    className={`font-semibold tabular-nums ${row.change > 0 ? 'text-good' : 'text-text'}`}
                  >
                    {row.change > 0 ? '+' : '−'}
                    {formatNumber(Math.abs(row.change))}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="panel p-8 text-center text-muted">Nothing here yet.</p>
          )}
          <Pager
            label="Credit history pages"
            page={page}
            pageCount={ledger.data.pageCount}
            onChange={(next) => setParams({ page: String(next), ...(match && { match }) })}
          />
        </>
      ) : ledger.isError ? (
        <Failure error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : (
        <Loading label="Loading your credit history" />
      )}
    </div>
  );
}
