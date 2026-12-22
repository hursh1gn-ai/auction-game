import { Link } from 'react-router';
import { primaryButton, secondaryButton, textLink } from '../components/ui.tsx';

const showcase = ['ferrari-f40', 'sony-playstation', 'coca-cola', 'rolex-submariner'];

export function LandingPage() {
  return (
    <div className="grid items-center gap-10 py-4 lg:min-h-[70dvh] lg:grid-cols-[1.1fr_1fr]">
      <title>Auction game</title>
      <div className="space-y-6">
        <h1 className="text-6xl sm:text-7xl lg:text-8xl">Outbid your friends, live.</h1>
        <p className="max-w-prose text-lg text-muted">
          Everyone starts with the same budget of fictional credits. Win the items you want before
          your money or the clock runs out.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to="/signup" className={primaryButton}>
            Create account
          </Link>
          <Link to="/signin" className={secondaryButton}>
            Sign in
          </Link>
        </div>
        <p className="text-muted">
          New here?{' '}
          <Link to="/rules" className={textLink}>
            Read how to play
          </Link>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3" aria-hidden="true">
        {showcase.map((name) => (
          <img
            key={name}
            src={`/items/products/${name}.svg`}
            alt=""
            width="320"
            height="280"
            className="w-full rounded-xl border border-line"
          />
        ))}
      </div>
    </div>
  );
}
