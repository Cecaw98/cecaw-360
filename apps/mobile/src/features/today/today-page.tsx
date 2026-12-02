import { FieldIcon } from '@cecaw/ui';
import { grantedScope } from '@cecaw/shared';
import { useSession } from '@/features/auth/use-session';
import { doualaDayKey, doualaLocalToIso, formatDateDouala } from '@cecaw/shared';
import { Link } from 'react-router-dom';
import { useMyActions } from '@/features/actions/api';
import { MissionCard } from '@/features/missions/mission-card';
import { useMyMissions } from '@/features/missions/api';

const OPEN = ['DECLARED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'];

/** Missions du jour de l'agent, et missions en retard qui restent à réaliser. */
export function TodayPage() {
  const { data: session } = useSession();
  const permissions = session?.user.permissions ?? [];
  const today = doualaDayKey(new Date());
  const tomorrow = new Date(new Date(`${today}T00:00:00Z`).getTime() + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const todayMissions = useMyMissions({
    from: doualaLocalToIso(today, '00:00'),
    to: doualaLocalToIso(tomorrow, '00:00'),
    sort: 'scheduledStartAt:asc',
  });
  const actions = useMyActions(true);
  const openActions = actions.data?.items ?? [];
  const overdueActions = openActions.filter((a) => a.overdue).length;
  const late = useMyMissions({ late: 'true', status: OPEN, sort: 'scheduledStartAt:asc' });
  const lateBefore = (late.data?.items ?? []).filter(
    (m) => m.scheduledStartAt && doualaDayKey(m.scheduledStartAt) < today,
  );

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">
        Aujourd’hui, {formatDateDouala(new Date())}
      </h1>

      <nav
        aria-label="Raccourcis terrain"
        className="mx-auto grid w-full max-w-lg grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3"
      >
        {(
          [
            {
              to: '/portfolio',
              label: 'Suivi du portefeuille',
              kind: 'clients',
              resource: 'loan',
              action: 'read',
            },
            {
              to: '/clients',
              label: 'Clients et prêts',
              kind: 'clients',
              resource: 'client',
              action: 'read',
            },
            {
              to: '/prospects/new',
              label: 'Nouveau prospect',
              kind: 'prospect',
              resource: 'prospect',
              action: 'create',
            },
            {
              to: '/missions',
              label: 'Mes missions',
              kind: 'missions',
              resource: 'mission',
              action: 'read',
            },
            {
              to: '/clients',
              label: 'Localiser un client',
              kind: 'locations',
              resource: 'location',
              action: 'create',
            },
            {
              to: '/missions',
              label: 'Rapport terrain',
              kind: 'report',
              resource: 'report',
              action: 'create',
            },
            {
              to: '/actions',
              label: 'Actions à suivre',
              kind: 'actions',
              resource: 'action',
              action: 'read',
            },
            {
              to: '/sync',
              label: 'Suivi des envois',
              kind: 'sync',
              resource: 'mission',
              action: 'read',
            },
          ] as const
        )
          .filter((t) => grantedScope(permissions, t.resource, t.action))
          .map((t) => (
            <Link
              key={t.label}
              to={t.to}
              className="flex aspect-square min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-amber-200/80 bg-gradient-to-b from-white to-amber-50/30 p-2 text-center text-cecaw-blue-900 shadow-[0_3px_12px_-4px_rgba(234,179,8,0.28)] transition-[border-color,box-shadow,background-color] duration-150 hover:border-amber-300 hover:shadow-[0_4px_14px_-4px_rgba(234,179,8,0.4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow focus-visible:ring-offset-2 active:bg-amber-50 motion-reduce:transition-none"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 ring-1 ring-amber-100 sm:h-10 sm:w-10">
                <FieldIcon kind={t.kind} className="h-6 w-6 sm:h-7 sm:w-7" />
              </span>
              <span className="text-[11px] font-semibold leading-[14px] sm:text-xs sm:leading-4">
                {t.label}
              </span>
            </Link>
          ))}
      </nav>
      <h2 className="font-semibold text-cecaw-blue-900">Missions du jour</h2>
      {todayMissions.isPending ? (
        <p role="status" className="text-cecaw-gray-700 text-sm">
          Chargement des missions…
        </p>
      ) : todayMissions.isError ? (
        <p role="alert" className="text-status-danger text-sm">
          {todayMissions.error instanceof Error
            ? todayMissions.error.message
            : 'Missions indisponibles.'}
        </p>
      ) : todayMissions.data.items.length === 0 ? (
        <div className="border-cecaw-gray-300 rounded-lg border border-dashed bg-white p-5 text-center text-sm">
          Aucune mission prévue aujourd’hui.
        </div>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Missions du jour">
          {todayMissions.data.items.map((m) => (
            <li key={m.id}>
              <MissionCard mission={m} />
            </li>
          ))}
        </ul>
      )}

      {lateBefore.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-status-danger font-semibold">
            Missions en retard à réaliser ({lateBefore.length})
          </h2>
          <ul className="flex flex-col gap-2" aria-label="Missions en retard">
            {lateBefore.map((m) => (
              <li key={m.id}>
                <MissionCard mission={m} showDate />
              </li>
            ))}
          </ul>
        </div>
      )}
      {openActions.length > 0 && (
        <Link
          to="/actions"
          className="border-cecaw-gray-300 flex items-center justify-between rounded-lg border bg-white p-3 text-sm"
        >
          <span className="font-semibold">Actions à poursuivre : {openActions.length}</span>
          {overdueActions > 0 && (
            <span className="text-status-danger rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold">
              {overdueActions} échue(s)
            </span>
          )}
        </Link>
      )}
    </section>
  );
}
