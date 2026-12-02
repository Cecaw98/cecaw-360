import { ROLE_LABELS, grantedScope, type AuthSession } from '@cecaw/shared';
import { DemoBanner } from '@cecaw/ui';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { SESSION_KEY } from '@/features/auth/use-session';
import { purgeLocalData, unsyncedCount } from '@/offline/db';
import { usePendingCount } from '@/offline/hooks';
import { api } from '@/services/api';
import { useOnline } from '@/services/device';

export function MobileShell({ session, children }: { session: AuthSession; children: ReactNode }) {
  const online = useOnline();
  const pending = usePendingCount();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = session;
  const canCreateProspect = grantedScope(user.permissions, 'prospect', 'create') !== null;

  /** D-016 : déconnexion bloquée tant que des opérations ne sont pas confirmées, sauf abandon explicite. */
  async function logout() {
    const unsynced = await unsyncedCount();
    if (
      unsynced > 0 &&
      !window.confirm(
        `${unsynced} opération(s) ne sont pas encore transmises au serveur. Si vous vous déconnectez maintenant, elles seront DÉFINITIVEMENT PERDUES. Confirmer la déconnexion ?`,
      )
    ) {
      navigate('/sync');
      return;
    }
    try {
      await api.logout();
    } finally {
      await purgeLocalData();
      queryClient.clear();
      queryClient.setQueryData(SESSION_KEY, null);
      navigate('/login', { replace: true });
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner mode={session.appMode} />
      <header className="bg-cecaw-blue-900 flex items-center justify-between gap-2 px-4 py-3 text-white">
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold">
            {user.firstName} {user.lastName}
          </div>
          <div className="truncate text-xs text-white/75">
            {user.roles.map((r) => ROLE_LABELS[r]).join(', ')} · {user.agency?.name ?? 'Transverse'}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span
            role="status"
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${online ? 'bg-status-success' : 'bg-cecaw-yellow text-cecaw-blue-900'}`}
          >
            {online ? 'En ligne' : 'Hors connexion'}
          </span>
          {pending > 0 && (
            <Link
              to="/sync"
              className="bg-cecaw-yellow text-cecaw-blue-900 rounded-full px-2 py-0.5 text-xs font-semibold"
              aria-label={`${pending} opération(s) en attente`}
            >
              {pending} en attente
            </Link>
          )}
        </div>
      </header>
      <main className="flex-1 p-4 pb-4">{children}</main>
      <div className="px-4 pb-20 text-center">
        <button
          type="button"
          onClick={logout}
          disabled={!online}
          className="text-cecaw-gray-700 h-10 text-sm underline disabled:opacity-60"
        >
          Se déconnecter
        </button>
      </div>
      <nav
        aria-label="Navigation"
        className={`border-cecaw-gray-300 fixed inset-x-0 bottom-0 grid ${canCreateProspect ? 'grid-cols-5' : 'grid-cols-4'} border-t bg-white text-xs font-semibold`}
      >
        {[
          ['/today', 'Aujourd’hui'],
          ['/missions', 'Missions'],
          ['/actions', 'Actions'],
          ['/prospects/new', 'Prospect +'],
          ['/sync', 'Synchro'],
        ]
          .filter(
            ([to]) =>
              to !== '/prospects/new' ||
              grantedScope(user.permissions, 'prospect', 'create') !== null,
          )
          .map(([to, label]) => (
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
      </nav>
    </div>
  );
}
