import { NavLink, Route, Routes } from 'react-router';
import { useMe } from '../../useMe.ts';
import { NotFoundPage } from '../NotFound.tsx';
import { AnnouncementPage } from './Announcement.tsx';
import { ItemEditorPage, ItemsPage } from './Items.tsx';
import { LogPage } from './Log.tsx';
import { OverviewPage } from './Overview.tsx';
import { PlayerPage, PlayersPage } from './Players.tsx';
import { ReportsPage } from './Reports.tsx';
import { RoomInspectPage, RoomsPage } from './Rooms.tsx';

const tabs = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/players', label: 'Players' },
  { to: '/admin/rooms', label: 'Rooms' },
  { to: '/admin/items', label: 'Items', adminOnly: true },
  { to: '/admin/announcement', label: 'Announcement', adminOnly: true },
  { to: '/admin/log', label: 'Log', adminOnly: true },
];

/** The server checks every request again. Hiding pages here only avoids dead ends. */
export default function AdminPages() {
  const { role } = useMe();
  if (role === 'PLAYER') return <NotFoundPage />;
  const isAdmin = role === 'ADMIN';
  return (
    <div className="space-y-6">
      <nav aria-label="Staff tools">
        <ul className="flex flex-wrap gap-1">
          {tabs
            .filter((tab) => isAdmin || !tab.adminOnly)
            .map(({ to, label }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/admin'}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-muted hover:text-text aria-[current=page]:bg-raised aria-[current=page]:text-accent-strong"
                >
                  {label}
                </NavLink>
              </li>
            ))}
        </ul>
      </nav>
      <Routes>
        <Route index element={<OverviewPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="players" element={<PlayersPage />} />
        <Route path="players/:id" element={<PlayerPage />} />
        <Route path="rooms" element={<RoomsPage />} />
        <Route path="rooms/:id" element={<RoomInspectPage />} />
        {isAdmin && (
          <>
            <Route path="items" element={<ItemsPage />} />
            <Route path="items/:id" element={<ItemEditorPage />} />
            <Route path="announcement" element={<AnnouncementPage />} />
            <Route path="log" element={<LogPage />} />
          </>
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </div>
  );
}
