import { MobileContextualHelp } from '@/components/mobile-contextual-help';
import { PortfolioPage, PortfolioLoanPage } from '@/features/portfolio/portfolio-pages';
import { ClientsPage, ClientPage } from '@/features/clients/clients-pages';
import { type ReactNode, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MobileShell } from '@/components/mobile-shell';
import { ActionDetailPage } from '@/features/actions/action-detail-page';
import { ActionsPage } from '@/features/actions/actions-page';
import { LoginPage } from '@/features/auth/login-page';
import { useSession } from '@/features/auth/use-session';
import { MissionDetailPage } from '@/features/missions/mission-detail-page';
import { MissionsPage } from '@/features/missions/missions-page';
import { NewProspectPage } from '@/features/prospects/new-prospect-page';
import { SyncPage } from '@/features/sync/sync-page';
import { TodayPage } from '@/features/today/today-page';
import { ensureLocalOwner, startSyncTriggers } from '@/offline/runtime';
import { UpdatePrompt } from './update-prompt';

function Protected({ children }: { children: ReactNode }) {
  const session = useSession();
  const userId = session.data?.user.id;
  // Données locales réservées à l'agent connecté ; synchronisation au démarrage et au retour du réseau.
  useEffect(() => {
    if (userId) void ensureLocalOwner(userId).then(startSyncTriggers);
  }, [userId]);
  if (session.isPending) {
    return (
      <p role="status" className="text-cecaw-gray-700 p-6 text-sm">
        Chargement…
      </p>
    );
  }
  if (session.isError) {
    return (
      <p role="alert" className="text-status-danger p-6 text-sm">
        {session.error instanceof Error ? session.error.message : 'Serveur injoignable.'}
      </p>
    );
  }
  if (!session.data) return <Navigate to="/login" replace />;
  return <MobileShell session={session.data}>{children}</MobileShell>;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/portfolio"
          element={
            <Protected>
              <PortfolioPage />
            </Protected>
          }
        />
        <Route
          path="/portfolio/:id"
          element={
            <Protected>
              <PortfolioLoanPage />
            </Protected>
          }
        />
        <Route
          path="/today"
          element={
            <Protected>
              <TodayPage />
            </Protected>
          }
        />
        <Route
          path="/missions"
          element={
            <Protected>
              <MissionsPage />
            </Protected>
          }
        />
        <Route
          path="/missions/:id"
          element={
            <Protected>
              <MissionDetailPage />
            </Protected>
          }
        />
        <Route
          path="/actions"
          element={
            <Protected>
              <ActionsPage />
            </Protected>
          }
        />
        <Route
          path="/actions/:id"
          element={
            <Protected>
              <ActionDetailPage />
            </Protected>
          }
        />
        <Route
          path="/sync"
          element={
            <Protected>
              <SyncPage />
            </Protected>
          }
        />
        <Route
          path="/prospects/new"
          element={
            <Protected>
              <NewProspectPage />
            </Protected>
          }
        />
        <Route
          path="/clients"
          element={
            <Protected>
              <ClientsPage />
            </Protected>
          }
        />
        <Route
          path="/clients/:id"
          element={
            <Protected>
              <ClientPage />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Routes>
      <UpdatePrompt />
      <MobileContextualHelp />
    </BrowserRouter>
  );
}
