import { secondaryButton } from './ui.tsx';

/** Hidden when everything fits on one page. */
export function Pager({
  label,
  page,
  pageCount,
  onChange,
}: {
  label: string;
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  if (pageCount <= 1 && page <= 1) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-4">
      <button
        type="button"
        className={secondaryButton}
        disabled={page <= 1}
        onClick={() => onChange(Math.min(page - 1, pageCount))}
      >
        Previous
      </button>
      <span className="text-muted">
        Page {page} of {pageCount}
      </span>
      <button
        type="button"
        className={secondaryButton}
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
