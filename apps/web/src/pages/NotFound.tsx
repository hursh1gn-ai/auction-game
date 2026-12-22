import { Link } from 'react-router';
import { PageTitle, secondaryButton } from '../components/ui.tsx';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md space-y-5 py-12 text-center">
      <PageTitle tab="Not found">Nothing here</PageTitle>
      <p className="text-muted">That page or item does not exist, or it is no longer available.</p>
      <Link to="/" className={secondaryButton}>
        Go to the home page
      </Link>
    </div>
  );
}
