'use client';

import { PRODUCT_NAME, ROLE_LABELS, type AuthSession } from '@cecaw/shared';
import { DemoBanner, LogoSlot, cn } from '@cecaw/ui';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SESSION_KEY } from '@/features/auth/use-session';
import { SearchBox } from '@/features/search/search-box';
import { api } from '@/lib/api';
import { can } from '@/lib/permissions';
import { CURRENT_STEP, NAVIGATION } from './navigation';
import { NotificationsBell } from './notifications-bell';

export function AppShell({ session, children }: { session: AuthSession; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const { user } = session;
  // Affichage seulement : l'API applique les droits de chaque catégorie (D-028).
  const canSearch = (['mission', 'client', 'prospect', 'location', 'action'] as const).some((r) =>
    can(user.permissions, r, 'read'),
  );

  async function logout() {
    setLeaving(true);
    try {
      await api.logout();
    } catch {
      // La session est de toute façon abandonnée côté client ; le serveur l'expire seul.
    }
    queryClient.setQueryData(SESSION_KEY, null);
    router.replace('/login');
  }

  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner mode={session.appMode} />
      <div className="flex flex-1">
        <aside className="bg-cecaw-blue-900 hidden w-64 shrink-0 flex-col text-white md:flex">
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
            <LogoSlot inverted className="h-9 w-16" />
            <span className="text-lg font-bold">{PRODUCT_NAME}</span>
          </div>
          <nav aria-label="Navigation principale" className="flex flex-col gap-0.5 p-3">
            {NAVIGATION.filter(
              (item) =>
                !item.requires ||
                can(
                  user.permissions,
                  item.requires.resource,
                  item.requires.action,
                  item.requires.scope,
                ),
            ).map((item) => {
              const available = item.delivered === true || item.availableAtStep <= CURRENT_STEP;
              // L'accueil (/dashboard) n'est actif que sur lui-même, pas sur /dashboard/kpis.
              const active =
                pathname === item.href ||
                (item.href !== '/dashboard' &&
                  pathname.startsWith(`${item.href}/`) &&
                  !NAVIGATION.some(
                    (other) =>
                      other.href !== item.href &&
                      other.href.startsWith(`${item.href}/`) &&
                      (pathname === other.href || pathname.startsWith(`${other.href}/`)),
                  ));
              const Icon = item.icon;
              const classes = cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm',
                active && 'bg-white/10 font-semibold',
                available ? 'hover:bg-white/10' : 'cursor-not-allowed text-white/45',
              );
              return available ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className={classes}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                </Link>
              ) : (
                <span
                  key={item.href}
                  className={classes}
                  title={`Disponible à l'étape ${item.availableAtStep}`}
                >
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                  <span className="ml-auto text-[10px] uppercase">
                    Étape {item.availableAtStep}
                  </span>
                </span>
              );
            })}
          </nav>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-cecaw-gray-300 flex h-14 items-center justify-between border-b bg-white px-4 md:px-6">
            <span className="text-cecaw-blue-900 font-semibold md:hidden">{PRODUCT_NAME}</span>
            <span className="text-cecaw-gray-700 hidden text-sm lg:block">
              {user.agency ? user.agency.name : 'Périmètre transverse'}
            </span>
            {canSearch && (
              <div className="hidden flex-1 justify-center px-4 md:flex">
                <SearchBox />
              </div>
            )}
            <div className="flex items-center gap-3">
              <NotificationsBell />
              <div className="text-right text-sm leading-tight">
                <div className="font-semibold">
                  {user.firstName} {user.lastName}
                </div>
                <div className="text-cecaw-gray-700 text-xs">
                  {user.roles.map((r) => ROLE_LABELS[r]).join(', ')} · {user.employeeCode}
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={logout} disabled={leaving}>
                <LogOut className="size-4" aria-hidden />
                <span className="hidden sm:inline">Se déconnecter</span>
              </Button>
            </div>
          </header>
          <nav
            aria-label="Navigation mobile"
            className="flex gap-2 overflow-x-auto border-b bg-white p-2 md:hidden"
          >
            {NAVIGATION.filter(
              (item) =>
                (!item.requires ||
                  can(
                    user.permissions,
                    item.requires.resource,
                    item.requires.action,
                    item.requires.scope,
                  )) &&
                (item.delivered || item.availableAtStep <= CURRENT_STEP),
            ).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className="shrink-0 rounded-md border px-3 py-2 text-sm text-cecaw-blue-900"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <main className="flex-1 p-4 pb-24 md:p-6 md:pb-24">{children}</main>
        </div>
      </div>
    </div>
  );
}
