// Parcours de visite sur le terminal (§4.7) : démarrer (GPS ponctuel) → saisir → photos →
// terminer (GPS ponctuel) → soumettre. Chaque étape est enregistrée localement puis synchronisée ;
// l'état affiché est toujours celui confirmé (ou non) par le serveur.
import {
  type FormPayload,
  GPS_UNAVAILABLE_LABELS,
  type MissionDetail,
  type ReportDetail,
  formatDateTimeDouala,
  payloadSchema,
} from '@cecaw/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { SyncBadge } from '@/components/sync-badge';
import type { OutboxOperation } from '@/offline/db';
import {
  addPhoto,
  endVisit,
  formFor,
  queueDraftSave,
  readDraft,
  resumeVisit,
  saveDraftLocally,
  startVisit,
  submitReport,
} from '@/offline/execution';
import { useLocalVisit, useOutbox } from '@/offline/hooks';
import { requestSync, syncEngine } from '@/offline/runtime';
import { api } from '@/services/api';
import { type CaptureResult, browserDevice, compressPhoto } from '@/services/device';
import { DynamicForm } from './dynamic-form';

const STEP_LABELS: Partial<Record<OutboxOperation['type'], string>> = {
  MISSION_START: 'Démarrage de la visite',
  REPORT_CREATE: 'Ouverture du rapport',
  REPORT_SAVE: 'Sauvegarde du brouillon',
  EVIDENCE_UPLOAD: 'Photo',
  VISIT_CHECK_OUT: 'Fin de visite',
  REPORT_SUBMIT: 'Soumission du rapport',
};

const btn = 'h-12 w-full rounded-md font-semibold disabled:opacity-60';

function describeCapture(c: CaptureResult) {
  return 'gps' in c
    ? `Position captée (précision ${Math.round(c.gps.accuracyMeters)} m).`
    : `Position non disponible : ${GPS_UNAVAILABLE_LABELS[c.gpsUnavailableReason].toLowerCase()}. La visite est enregistrée sans GPS.`;
}

export function ExecutionPanel({ mission }: { mission: MissionDetail }) {
  const visit = useLocalVisit(mission.id);
  const ops = useOutbox(mission.id);
  const queryClient = useQueryClient();
  const syncedCount = ops.filter((o) => o.status === 'SYNCED').length;
  // Chaque confirmation du serveur rafraîchit la fiche (statut réel de la mission).
  useEffect(() => {
    if (syncedCount > 0) {
      void queryClient.invalidateQueries({ queryKey: ['mission', mission.id] });
      void queryClient.invalidateQueries({ queryKey: ['my-missions'] });
    }
  }, [syncedCount, mission.id, queryClient]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<FormPayload | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saveTimer = useRef<number | undefined>(undefined);
  const controlledForm = mission.counterVerification?.controlledForm ?? null;
  const definition = formFor(mission.missionType.code, controlledForm);
  const ref = {
    id: mission.id,
    reference: mission.reference,
    missionTypeCode: mission.missionType.code,
    controlledForm,
  };

  // Brouillon local déchiffré au chargement.
  useEffect(() => {
    if (visit && payload === null) void readDraft(visit).then(setPayload);
  }, [visit, payload]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible.');
    } finally {
      setBusy(null);
    }
  };

  if (!definition) return null;

  // ---------------------------------------------------------------- avant démarrage
  if (!visit) {
    if (mission.allowedActions.includes('start')) {
      return (
        <section className="flex flex-col gap-2">
          <button
            type="button"
            className={`${btn} bg-cecaw-blue-900 text-white`}
            disabled={busy !== null}
            onClick={() =>
              run('Localisation en cours…', async () => {
                const capture = await browserDevice.capturePositionOnce();
                await startVisit(ref, capture);
                setPayload({});
                setNotice(describeCapture(capture));
              })
            }
          >
            {busy ?? 'Démarrer la visite'}
          </button>
          <p className="text-cecaw-gray-500 text-xs">
            Une seule position est enregistrée à l’arrivée, puis au départ. Aucun suivi continu.
          </p>
          {error && (
            <p role="alert" className="text-status-danger text-sm">
              {error}
            </p>
          )}
        </section>
      );
    }
    if (mission.status === 'IN_PROGRESS' && mission.assignedTo && navigator.onLine) {
      return (
        <section className="flex flex-col gap-2">
          <p className="text-sm">Cette visite a été démarrée sur un autre terminal.</p>
          <button
            type="button"
            className={`${btn} border-cecaw-blue-900 text-cecaw-blue-900 border`}
            disabled={busy !== null}
            onClick={() =>
              run('Reprise…', async () => {
                await resumeVisit(ref, async () => {
                  const list = await api.request<{ items: { id: string }[] }>(
                    `/reports?missionId=${mission.id}`,
                  );
                  const id = list.items[0]?.id;
                  return id ? api.request<ReportDetail>(`/reports/${id}`) : null;
                });
                setPayload(null);
              })
            }
          >
            {busy ?? 'Reprendre la visite sur ce téléphone'}
          </button>
          {error && (
            <p role="alert" className="text-status-danger text-sm">
              {error}
            </p>
          )}
        </section>
      );
    }
    return null;
  }

  // ---------------------------------------------------------------- visite en cours
  const opOf = (id?: string) => ops.find((o) => o.opId === id);
  const submitOp = opOf(visit.submitOpId);
  const submitted = !!visit.submitOpId;
  const ended = !!visit.checkOutOpId;
  const value = payload ?? {};

  const onChange = (next: FormPayload) => {
    setPayload(next);
    setErrors({});
    window.clearTimeout(saveTimer.current);
    // Sauvegarde locale chiffrée, sans réseau (brouillon jamais perdu).
    saveTimer.current = window.setTimeout(() => void saveDraftLocally(mission.id, next), 500);
  };

  const validateForSubmit = () => {
    const parsed = payloadSchema(definition, 'submit').safeParse(value);
    if (parsed.success) return true;
    setErrors(
      Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? ''), i.message])),
    );
    setError('Le formulaire contient des erreurs : corrigez les champs signalés.');
    return false;
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Visite en cours">
      <div className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
        <h2 className="mb-2 font-semibold">Suivi de la synchronisation</h2>
        <ul className="flex flex-col gap-1.5" aria-label="Opérations de la visite">
          {ops.map((o) => (
            <li key={o.opId} className="flex items-center justify-between gap-2">
              <span>
                {STEP_LABELS[o.type] ?? o.type}
                <span className="text-cecaw-gray-500 ml-1 text-xs">
                  {formatDateTimeDouala(o.recordedAtDevice)}
                </span>
              </span>
              <SyncBadge state={o.status} />
            </li>
          ))}
        </ul>
        {ops.some((o) => o.lastError && o.status !== 'SYNCED') && (
          <p className="text-status-warning mt-2 text-xs">
            {ops.find((o) => o.lastError && o.status !== 'SYNCED')!.lastError}
          </p>
        )}
        {notice && <p className="text-cecaw-gray-700 mt-2 text-xs">{notice}</p>}
      </div>

      {submitted ? (
        <div role="status" className="border-cecaw-gray-300 rounded-lg border bg-white p-4 text-sm">
          {submitOp?.status === 'SYNCED' ? (
            <p className="text-status-success font-semibold">
              Rapport transmis et figé le {formatDateTimeDouala(submitOp.syncedAt!)}. Toute
              correction passera par un addendum.
            </p>
          ) : submitOp?.status === 'CONFLICT' || submitOp?.status === 'SYNC_ERROR' ? (
            <>
              <p className="text-status-danger font-semibold">
                Rapport NON transmis : {submitOp.lastError}
              </p>
              {submitOp.status === 'SYNC_ERROR' && (
                <button
                  type="button"
                  className={`${btn} border-cecaw-blue-900 text-cecaw-blue-900 mt-2 border`}
                  onClick={() => void syncEngine.retry(submitOp.opId).then(() => requestSync(true))}
                >
                  Réessayer
                </button>
              )}
            </>
          ) : (
            <p className="text-status-warning font-semibold">
              Rapport enregistré sur le téléphone, en attente d’envoi. Il n’est pas encore transmis
              : il le sera dès le retour du réseau.
            </p>
          )}
        </div>
      ) : (
        <>
          <DynamicForm definition={definition} value={value} errors={errors} onChange={onChange} />

          <div className="flex flex-col gap-2">
            <label
              className={`${btn} border-cecaw-gray-300 text-cecaw-blue-900 flex cursor-pointer items-center justify-center border bg-white`}
            >
              Ajouter une photo ({visit.photoOpIds.length})
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void run('Compression de la photo…', async () => {
                      const photo = await compressPhoto(file);
                      await addPhoto(visit, photo, null);
                    });
                  }
                }}
              />
            </label>
            <button
              type="button"
              className={`${btn} border-cecaw-gray-300 text-cecaw-blue-900 border bg-white`}
              disabled={busy !== null}
              onClick={() => run('Enregistrement…', () => queueDraftSave(visit, value))}
            >
              Enregistrer le brouillon
            </button>
            {!ended ? (
              <button
                type="button"
                className={`${btn} bg-cecaw-blue-700 text-white`}
                disabled={busy !== null}
                onClick={() =>
                  run('Localisation en cours…', async () => {
                    const capture = await browserDevice.capturePositionOnce();
                    await saveDraftLocally(mission.id, value);
                    await endVisit(visit, capture);
                    setNotice(describeCapture(capture));
                  })
                }
              >
                {busy === 'Localisation en cours…' ? busy : 'Terminer la visite (départ du lieu)'}
              </button>
            ) : (
              <button
                type="button"
                className={`${btn} bg-cecaw-blue-900 text-white`}
                disabled={busy !== null}
                onClick={() => {
                  if (!validateForSubmit()) return;
                  if (
                    !window.confirm(
                      'Soumettre le rapport ? Après transmission, il sera figé ; les corrections se feront par addendum.',
                    )
                  )
                    return;
                  void run('Soumission…', () => submitReport(visit, value));
                }}
              >
                Soumettre le rapport
              </button>
            )}
          </div>
          {ended && (
            <p className="text-cecaw-gray-700 text-xs">
              Visite terminée le {formatDateTimeDouala(visit.endedAtDevice!)}.
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-status-danger text-sm">
          {error}
        </p>
      )}
    </section>
  );
}
