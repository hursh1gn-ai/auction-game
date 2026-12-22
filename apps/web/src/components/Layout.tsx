import type { Me } from '@auction/shared';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Announcement } from './Announcement.tsx';
import { Avatar } from './Avatar.tsx';
import { GavelIcon, GridIcon, HomeIcon, PersonIcon, SlidersIcon } from './icons.tsx';
import { textLink } from './ui.tsx';

const links = [
  { to: '/dashboard', label: 'Home', Icon: HomeIcon },
  { to: '/catalogue', label: 'Catalogue', Icon: GridIcon },
  { to: '/profile', label: 'Profile', Icon: PersonIcon },
  { to: '/settings', label: 'Settings', Icon: SlidersIcon },
];

export function Layout({ me }: { me: Me | null }) {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-20 rounded-lg bg-accent px-4 py-3 font-semibold text-ink focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link
            to={me ? '/dashboard' : '/'}
            className="flex min-h-11 items-center gap-2 font-display text-2xl font-bold"
          >
            <span className="text-gold">
              <GavelIcon />
            </span>
            Auction game
          </Link>
          {me ? (
            <div className="flex items-center gap-2 font-semibold">
              <Avatar name={me.avatarKey} className="size-9" />
              <span className="hidden max-w-48 truncate sm:block">{me.displayName}</span>
            </div>
          ) : (
            <Link to="/rules" className={`${textLink} inline-flex min-h-11 items-center`}>
              How to play
            </Link>
          )}
        </div>
      </header>
      {me && <Announcement />}
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
        {me && (
          // Along the bottom on phones, within thumb reach. Down the side on wider screens.
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:static md:w-48 md:shrink-0 md:border-0 md:bg-transparent md:py-8 md:pl-4"
          >
            <ul className="grid grid-cols-4 md:grid-cols-1 md:gap-1">
              {links.map(({ to, label, Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm font-medium text-muted hover:text-text aria-[current=page]:text-accent-strong aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-4 md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-base md:aria-[current=page]:bg-raised md:aria-[current=page]:no-underline"
                  >
                    <Icon />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className={`min-w-0 flex-1 px-4 py-8 ${me ? 'pb-28 md:pb-10 md:pl-8' : ''}`}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
