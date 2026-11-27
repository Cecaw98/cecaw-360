import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MobileShell } from '@/components/mobile-shell';
import { LoginPage } from '@/features/auth/login-page';
import { useSession } from '@/features/auth/use-session';
import { MissionDetailPage } from '@/features/missions/mission-detail-page';
import { MissionsPage } from '@/features/missions/missions-page';
import { TodayPage } from '@/features/today/today-page';
import { UpdatePrompt } from './update-prompt';

function Protected({ children }: { children: ReactNode }) {
  const session = useSession();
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
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Routes>
      <UpdatePrompt />
    </BrowserRouter>
  );
}
