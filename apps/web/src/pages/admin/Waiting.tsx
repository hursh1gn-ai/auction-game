import { Link } from 'react-router';
import { ApiError } from '../../api.ts';
import { Failure, Loading, PageTitle, textLink } from '../../components/ui.tsx';

/** For a page whose data has not arrived. */
export function Waiting({ query }: { query: { error: unknown; refetch: () => unknown } }) {
  if (query.error instanceof ApiError && query.error.code === 'SIGN_IN_AGAIN') {
    return (
      <div className="panel max-w-md space-y-3 p-6">
        <PageTitle tab="Staff tools">Sign in again</PageTitle>
        <p>Staff tools need a sign-in from the last 12 hours.</p>
        <Link to="/settings" className={textLink}>
          Go to settings to sign out, then sign in again
        </Link>
      </div>
    );
  }
  return query.error ? (
    <Failure error={query.error} onRetry={() => void query.refetch()} />
  ) : (
    <Loading label="Loading" />
  );
}
