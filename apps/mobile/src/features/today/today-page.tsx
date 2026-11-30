import { doualaDayKey, doualaLocalToIso, formatDateDouala } from '@cecaw/shared';
import { Link } from 'react-router-dom';
import { useMyActions } from '@/features/actions/api';
import { MissionCard } from '@/features/missions/mission-card';
import { useMyMissions } from '@/features/missions/api';

const OPEN = ['DECLARED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'];

/** Missions du jour de l'agent, et missions en retard qui restent à réaliser. */
export function TodayPage() {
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
