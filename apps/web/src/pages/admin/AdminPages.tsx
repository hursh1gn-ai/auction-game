import { overviewSchema } from '@auction/shared';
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
import { useStaffQuery } from './useStaffQuery.ts';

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
  const overview = useStaffQuery('overview', overviewSchema, 15_000);
  if (role === 'PLAYER') return <NotFoundPage />;
  const isAdmin = role === 'ADMIN';
  const open = overview.data?.openReports;
  return (
    <div className="space-y-6">
      <nav aria-label="Staff tools">
        <ul className="flex overflow-x-auto border-b border-line px-0.5">
          {tabs
            .filter((tab) => isAdmin || !tab.adminOnly)
            .map(({ to, label }) => (
              <li key={to} className="shrink-0">
                <NavLink
                  to={to}
                  end={to === '/admin'}
                  className="inline-flex min-h-12 items-center border-b-3 border-transparent px-2.5 font-medium sm:px-4 text-muted -outline-offset-3! hover:text-text aria-[current=page]:border-accent-hover aria-[current=page]:text-accent-strong"
                >
                  {label}
                  {to === '/admin/reports' && Boolean(open) && ` (${open})`}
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
