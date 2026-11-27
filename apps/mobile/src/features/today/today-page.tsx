import { formatDateDouala } from '@cecaw/shared';

/** Missions du jour : l'écran est livré à l'étape 2 (planification). Aucune donnée simulée ici. */
export function TodayPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">
        Aujourd’hui, {formatDateDouala(new Date())}
      </h1>
      <div className="border-cecaw-gray-300 rounded-lg border border-dashed bg-white p-5 text-center text-sm">
        <p className="font-semibold">Vos missions du jour apparaîtront ici.</p>
        <p className="text-cecaw-gray-700 mt-1">
          Fonctionnalité livrée à l’étape 2 (planification des missions).
        </p>
      </div>
    </section>
  );
}
