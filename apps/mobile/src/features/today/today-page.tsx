import { doualaDayKey, doualaLocalToIso, formatDateDouala } from '@cecaw/shared';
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
      <p className="text-cecaw-gray-500 text-xs">
        Le démarrage d’une visite (position GPS ponctuelle, compte rendu, hors connexion) arrive à
        l’étape 3.
      </p>
    </section>
  );
}
