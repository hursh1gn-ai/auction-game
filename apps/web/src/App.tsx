import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { meQuery } from './api.ts';
import { Layout } from './components/Layout.tsx';
import { Failure, Loading } from './components/ui.tsx';
import { CataloguePage } from './pages/Catalogue.tsx';
import { CreateRoomPage } from './pages/CreateRoom.tsx';
import { CreditsPage } from './pages/Credits.tsx';
import { DashboardPage } from './pages/Dashboard.tsx';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/ResetPassword.tsx';
import { ItemPage } from './pages/Item.tsx';
import { JoinRoomPage } from './pages/JoinRoom.tsx';
import { LandingPage } from './pages/Landing.tsx';
import { MatchPage } from './pages/Match.tsx';
import { MatchesPage } from './pages/Matches.tsx';
import { NotFoundPage } from './pages/NotFound.tsx';
import { ProfilePage } from './pages/Profile.tsx';
import { PublicRoomsPage } from './pages/PublicRooms.tsx';
import { RoomPage } from './pages/Room.tsx';
import { RulesPage } from './pages/Rules.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { SignInPage, SignUpPage } from './pages/SignIn.tsx';

/** Loaded when staff open it, so players never download it. */
const AdminPages = lazy(() => import('./pages/admin/AdminPages.tsx'));

/** Only addresses inside this app are allowed, so a crafted link cannot send a player elsewhere. */
const safeNext = (next: string | null) => (next && /^\/[^/\\]/.test(next) ? next : '/dashboard');

function MembersOnly() {
  const me = useQuery(meQuery);
  const { pathname, search } = useLocation();
  if (me.isPending) return <Loading label="Loading your account" />;
  if (me.data === undefined) return <Failure error={me.error} onRetry={() => void me.refetch()} />;
  if (!me.data)
    return <Navigate to={`/signin?next=${encodeURIComponent(pathname + search)}`} replace />;
  return <Outlet context={me.data} />;
}

function VisitorsOnly() {
  const me = useQuery(meQuery);
  const [params] = useSearchParams();
  if (me.isPending) return <Loading label="Loading" />;
  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;
  return <Outlet />;
}

export function App() {
  const me = useQuery(meQuery);
  const reducedMotion = me.data?.settings.reducedMotion ?? false;
  useEffect(() => {
    document.documentElement.dataset['reducedMotion'] = String(reducedMotion);
  }, [reducedMotion]);

  return (
    <Routes>
      <Route element={<Layout me={me.data ?? null} />}>
        <Route element={<VisitorsOnly />}>
          <Route index element={<LandingPage />} />
          <Route path="signin" element={<SignInPage />} />
          <Route path="signup" element={<SignUpPage />} />
        </Route>
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="rules" element={<RulesPage />} />
        <Route element={<MembersOnly />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="catalogue" element={<CataloguePage />} />
          <Route path="catalogue/:slug" element={<ItemPage />} />
          <Route path="join" element={<JoinRoomPage />} />
          <Route path="rooms" element={<PublicRoomsPage />} />
          <Route path="rooms/new" element={<CreateRoomPage />} />
          <Route path="rooms/:roomId" element={<RoomPage />} />
          <Route
            path="admin/*"
            element={
              <Suspense fallback={<Loading label="Loading the staff tools" />}>
                <AdminPages />
              </Suspense>
            }
          />
          <Route path="matches" element={<MatchesPage />} />
          <Route path="matches/:matchId" element={<MatchPage />} />
          <Route path="credits" element={<CreditsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
