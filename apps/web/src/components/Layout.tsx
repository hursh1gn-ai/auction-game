import { APP_NAME, type Me } from '@auction/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router';
import { HeaderSlot } from '../headerSlot.ts';
import { Announcement } from './Announcement.tsx';
import { Avatar } from './Avatar.tsx';
import { Brand } from './Brand.tsx';
import { GearIcon, HomeIcon, PersonIcon, RoomsIcon } from './icons.tsx';
import { textLink } from './ui.tsx';

const links = [
  { to: '/dashboard', label: 'Home', Icon: HomeIcon },
  { to: '/rooms', label: 'Live rooms', Icon: RoomsIcon },
  { to: '/profile', label: 'Profile', Icon: PersonIcon },
  { to: '/settings', label: 'Settings', Icon: GearIcon },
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
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const room = useMatch('/rooms/:roomId');
  const inRoom = Boolean(me && room && room.params.roomId !== 'new');
  const inAdmin = Boolean(me && me.role !== 'PLAYER' && pathname.startsWith('/admin'));
  /** Everywhere else the menu stands at the side on wide screens, and the header is not needed. */
  const hasSidebar = Boolean(me) && !inRoom && !inAdmin;

  return (
    <div
      className={`flex min-h-dvh flex-col ${hasSidebar ? 'md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-[auto_1fr]' : ''}`}
    >
      <a
        href="#main"
        className="sr-only z-20 rounded-lg bg-accent px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header
        className={`border-b border-line bg-panel/90 ${hasSidebar ? 'md:row-span-2 md:border-0 md:bg-transparent' : ''}`}
      >
        <div
          className={`mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:gap-5 ${hasSidebar ? 'md:sticky md:top-0 md:frame-steel md:h-dvh md:flex-col md:items-stretch md:justify-start md:gap-6 md:p-0' : ''}`}
        >
          {inAdmin ? (
            <Link to="/dashboard" className="flex min-h-11 items-center gap-2.5 font-semibold">
              <HomeIcon />
              {APP_NAME} · Admin portal
            </Link>
          ) : (
            <Link
              to={me ? '/dashboard' : '/'}
              aria-label={APP_NAME}
              className={`flex min-h-11 items-center ${inRoom ? 'max-sm:[&_span>span:last-child]:sr-only' : ''}`}
            >
              <Brand />
            </Link>
          )}
          {inRoom && <div ref={setSlot} className="flex min-w-0 flex-1 items-center gap-3" />}
          {!me && (
            <Link to="/rules" className={`${textLink} inline-flex min-h-11 items-center`}>
              How to play
            </Link>
          )}
          {me && !inRoom && (
            <div
              className={`flex items-center gap-2.5 font-semibold ${inAdmin ? '' : 'md:hidden'}`}
            >
              <Avatar name={me.avatarKey} className="size-9" />
              <span className="hidden max-w-48 truncate sm:block">{me.displayName}</span>
            </div>
          )}
          {me && (
            // Along the bottom on phones, within thumb reach. Down the side on wider screens.
            <nav
              aria-label="Main"
              className={`fixed inset-x-0 bottom-0 z-10 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] ${hasSidebar ? 'md:static md:-mx-3 md:frame md:bg-transparent md:p-0' : 'md:hidden'}`}
            >
              <ul className="grid grid-cols-4 md:-m-3 md:grid-cols-1 md:gap-1.5">
                {links.map(({ to, label, Icon }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      end={to === '/rooms'}
                      className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted hover:text-text aria-[current=page]:text-neon md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:border md:border-transparent md:px-3 md:text-base md:text-text md:hover:bg-raised md:aria-[current=page]:border-neon md:aria-[current=page]:bg-[#1b4a68] md:aria-[current=page]:text-white"
                    >
                      <Icon />
                      {label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </header>
      {me ? <Announcement /> : null}
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className={`mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 md:py-8 ${me ? 'pb-28 md:pb-10' : ''} ${hasSidebar ? 'md:px-8' : ''}`}
      >
        <HeaderSlot value={slot}>
          <Outlet />
        </HeaderSlot>
      </main>
    </div>
  );
}
