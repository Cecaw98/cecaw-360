import { doualaDayKey, doualaLocalToIso } from '@cecaw/shared';
import { useState } from 'react';
import { MissionCard } from './mission-card';
import { useMyMissions } from './api';

/** Toutes les missions de l'agent : à venir ou passées. */
export function MissionsPage() {
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const today = doualaLocalToIso(doualaDayKey(new Date()), '00:00');
  const missions = useMyMissions(
    tab === 'upcoming'
      ? { from: today, sort: 'scheduledStartAt:asc' }
      : { to: today, sort: 'scheduledStartAt:desc' },
  );

  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">Mes missions</h1>
      <div role="tablist" className="bg-cecaw-gray-100 grid grid-cols-2 gap-1 rounded-lg p-1">
        {(['upcoming', 'past'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 rounded-md text-sm font-semibold ${tab === t ? 'text-cecaw-blue-900 bg-white shadow' : 'text-cecaw-gray-700'}`}
          >
            {t === 'upcoming' ? 'À venir' : 'Passées'}
          </button>
        ))}
      </div>
      {missions.isPending ? (
        <p role="status" className="text-cecaw-gray-700 text-sm">
          Chargement…
        </p>
      ) : missions.isError ? (
        <p role="alert" className="text-status-danger text-sm">
          Missions indisponibles.
        </p>
      ) : missions.data.items.length === 0 ? (
        <p className="text-cecaw-gray-700 text-sm">Aucune mission.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {missions.data.items.map((m) => (
            <li key={m.id}>
              <MissionCard mission={m} showDate />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
