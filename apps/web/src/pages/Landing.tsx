import { APP_NAME } from '@auction/shared';
import { Link } from 'react-router';
import { primaryButton, secondaryButton, textLink } from '../components/ui.tsx';

const showcase = ['toyota', 'nvidia', 'coca-cola', 'nike'];

export function LandingPage() {
  return (
    <div className="grid items-center gap-10 py-4 lg:min-h-[70dvh] lg:grid-cols-[1.1fr_1fr]">
      <title>{APP_NAME}</title>
      <div className="space-y-6">
        <h1 className="text-4xl font-bold! sm:text-6xl">Outbid your friends, live.</h1>
        <p className="max-w-prose text-lg text-muted">
          Win shares in real companies with made-up credits. Then watch a made-up stock market go
          wild, sell at the right moment and finish with the most.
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
      <div className="grid grid-cols-2 gap-5" aria-hidden="true">
        {showcase.map((name) => (
          <img
            key={name}
            src={`/items/companies/${name}.svg`}
            alt=""
            width="320"
            height="280"
            className="w-full rounded-xl glow"
          />
        ))}
      </div>
    </div>
  );
}
