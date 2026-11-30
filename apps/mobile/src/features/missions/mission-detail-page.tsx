import {
  ApiClientError,
  MISSION_STATUS_LABELS,
  formatDateTimeDouala,
  doualaTime,
} from '@cecaw/shared';
import { Link, useParams } from 'react-router-dom';
import { ExecutionPanel } from '@/features/report/execution-panel';
import { useLocalVisit } from '@/offline/hooks';
import { type Offline, useAcceptMission, useMission, useTarget } from './api';

const LOCATION_TYPES: Record<string, string> = { HOME: 'Domicile', BUSINESS: 'Lieu d’activité' };
const VERIFICATION: Record<string, string> = {
  DECLARED: 'déclaré',
  VISITED: 'visité',
  VERIFIED: 'vérifié',
  DISPUTED: 'contesté',
  OBSOLETE: 'obsolète',
};

export function MissionDetailPage() {
  const { id = '' } = useParams();
  const mission = useMission(id);
  // Contre-vérification : la cible à visiter est celle de la mission contrôlée.
  const control = mission.data?.counterVerification ?? null;
  const targetRef = control?.controlledTarget ?? mission.data?.target;
  const target = useTarget(targetRef?.type, targetRef?.id);
  const accept = useAcceptMission(id);
  const localVisit = useLocalVisit(id);

  if (mission.isPending)
    return (
      <p role="status" className="text-cecaw-gray-700 text-sm">
        Chargement…
      </p>
    );
  if (mission.isError) {
    return (
      <p role="alert" className="text-status-danger text-sm">
        {mission.error instanceof ApiClientError ? mission.error.message : 'Mission indisponible.'}
      </p>
    );
  }
  const m = mission.data;

  return (
    <article className="flex flex-col gap-4">
      <Link to="/today" className="text-cecaw-blue-700 text-sm">
        ← Retour
      </Link>
      <header>
        <p className="text-cecaw-gray-700 font-mono text-xs">{m.reference}</p>
        <h1 className="text-cecaw-blue-900 text-lg font-bold">
          {control ? control.controlledTarget.label : m.target.label}
        </h1>
        <p className="text-sm">{m.missionType.name}</p>
        <p className="mt-1 text-sm">
          <span className="font-semibold">
            {localVisit && !localVisit.submitOpId && m.status !== 'IN_PROGRESS'
              ? 'En cours (démarrée sur ce téléphone)'
              : MISSION_STATUS_LABELS[m.status]}
          </span>
          {m.late && <span className="text-status-danger font-semibold"> · en retard</span>}
        </p>
      </header>

      {control && (
        <section className="border-cecaw-blue-700 bg-cecaw-blue-50 rounded-lg border p-3 text-sm">
          <h2 className="text-cecaw-blue-900 mb-1 font-semibold">
            Contre-vérification indépendante
          </h2>
          <p>
            Contrôle de la mission {control.originalMissionReference} ({control.originalMissionType}
            ).
          </p>
          <p className="text-cecaw-gray-700 mt-1">
            Saisissez vos propres constats. Le constat initial n’est pas affiché, pour garantir
            l’indépendance du contrôle ; la comparaison est faite après la soumission.
          </p>
        </section>
      )}

      <section className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
        <h2 className="mb-1 font-semibold">Horaire prévu</h2>
        <p>
          {m.scheduledStartAt ? formatDateTimeDouala(m.scheduledStartAt) : '—'}
          {m.scheduledEndAt ? ` → ${doualaTime(m.scheduledEndAt)}` : ''}
        </p>
        {m.description && <p className="text-cecaw-gray-700 mt-2">{m.description}</p>}
      </section>

      <section className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
        <h2 className="mb-1 font-semibold">Cible et lieux connus</h2>
        {target.isPending && target.fetchStatus !== 'idle' ? (
          <p className="text-cecaw-gray-700">Chargement…</p>
        ) : target.data ? (
          <>
            {target.data.phone && (
              <a
                href={`tel:${target.data.phone.replaceAll(' ', '')}`}
                className="text-cecaw-blue-700 underline"
              >
                {target.data.phone}
              </a>
            )}
            <ul className="mt-2 flex flex-col gap-2">
              {target.data.locations.length === 0 && (
                <li className="text-cecaw-gray-700">Aucun lieu enregistré.</li>
              )}
              {target.data.locations.map((l) => (
                <li key={l.id}>
                  <span className="font-medium">
                    {LOCATION_TYPES[l.locationType] ?? l.locationType}
                  </span>{' '}
                  <span className="text-cecaw-gray-500 text-xs">
                    ({VERIFICATION[l.verificationStatus] ?? l.verificationStatus})
                  </span>
                  <div className="text-cecaw-gray-700">{l.addressText}</div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-cecaw-gray-700">
            Fiche de la cible non accessible depuis votre profil.
          </p>
        )}
      </section>

      {(m as Offline<typeof m>).__offlineSince && (
        <p
          role="status"
          className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-2 text-xs"
        >
          Hors connexion : fiche affichée telle qu’enregistrée le{' '}
          {formatDateTimeDouala(new Date((m as Offline<typeof m>).__offlineSince!))}.
        </p>
      )}

      {!localVisit && m.allowedActions.includes('accept') && (
        <button
          type="button"
          disabled={accept.isPending}
          onClick={() => accept.mutate()}
          className="bg-cecaw-blue-900 h-12 rounded-md font-semibold text-white disabled:opacity-60"
        >
          {accept.isPending ? 'Envoi…' : 'Accepter la mission'}
        </button>
      )}
      {accept.isError && (
        <p role="alert" className="text-status-danger text-sm">
          {accept.error instanceof ApiClientError
            ? accept.error.message
            : 'Acceptation impossible.'}
        </p>
      )}
      <ExecutionPanel mission={m} />
    </article>
  );
}
