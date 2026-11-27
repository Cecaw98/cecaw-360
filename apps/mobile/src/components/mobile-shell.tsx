import { ROLE_LABELS, type AuthSession } from '@cecaw/shared';
import { DemoBanner } from '@cecaw/ui';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { SESSION_KEY } from '@/features/auth/use-session';
import { api } from '@/services/api';
import { useOnline } from '@/services/device';

export function MobileShell({ session, children }: { session: AuthSession; children: ReactNode }) {
  const online = useOnline();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = session;

  async function logout() {
    try {
      await api.logout();
    } finally {
      queryClient.setQueryData(SESSION_KEY, null);
      navigate('/login', { replace: true });
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner mode={session.appMode} />
      <header className="bg-cecaw-blue-900 flex items-center justify-between px-4 py-3 text-white">
        <div className="leading-tight">
          <div className="font-semibold">
            {user.firstName} {user.lastName}
          </div>
          <div className="text-xs text-white/75">
            {user.roles.map((r) => ROLE_LABELS[r]).join(', ')} · {user.agency?.name ?? 'Transverse'}
          </div>
        </div>
        <span
          role="status"
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${online ? 'bg-status-success' : 'bg-cecaw-yellow text-cecaw-blue-900'}`}
        >
          {online ? 'En ligne' : 'Hors connexion'}
        </span>
      </header>
      <main className="flex-1 p-4">{children}</main>
      <nav
        aria-label="Navigation"
        className="border-cecaw-gray-300 sticky bottom-0 grid grid-cols-3 border-t bg-white text-sm font-semibold"
      >
        {[
          ['/today', 'Aujourd’hui'],
          ['/missions', 'Missions'],
        ].map(([to, label]) => (
          <NavLink
            key={to}
            to={to!}
            className={({ isActive }) =>
              `flex h-14 items-center justify-center ${isActive ? 'text-cecaw-blue-900 border-cecaw-yellow border-t-4' : 'text-cecaw-gray-700'}`
            }
          >
            {label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={logout}
          disabled={!online}
          className="text-cecaw-gray-700 h-14 text-sm disabled:opacity-60"
        >
          Déconnexion
        </button>
      </nav>
    </div>
  );
}
