import { controlClass } from './Form.tsx';
import { secondaryButton } from './ui.tsx';

export function SearchBox({
  label,
  value,
  onSearch,
}: {
  label: string;
  value: string;
  onSearch: (text: string) => void;
}) {
  return (
    <form
      key={value}
      role="search"
      className="grid max-w-md grid-cols-[1fr_auto] gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim());
      }}
    >
      <input
        type="search"
        name="search"
        aria-label={label}
        placeholder={label}
        defaultValue={value}
        maxLength={60}
        className={controlClass}
      />
      <button type="submit" className={secondaryButton}>
        Search
      </button>
    </form>
  );
}
