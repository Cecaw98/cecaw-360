// Détail d'une action : démarrer et déclarer la réalisation, y compris hors connexion.
// L'état affiché suit la file locale : « transmis » seulement après confirmation du serveur.
import {
  ACTION_EVENT_LABELS,
  ACTION_STATUS_LABELS,
  ACTION_TYPE_LABELS,
  ApiClientError,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SyncBadge } from '@/components/sync-badge';
import type { Offline } from '@/features/missions/api';
import { actionLocalId, queueActionComplete, queueActionStart } from '@/offline/actions';
import { useOutbox } from '@/offline/hooks';
import { requestSync, syncEngine } from '@/offline/runtime';
import { api } from '@/services/api';
import { useOnline } from '@/services/device';
import { useAction } from './api';

const btn = 'h-12 w-full rounded-md font-semibold disabled:opacity-60';

export function ActionDetailPage() {
  const { id = '' } = useParams();
  const action = useAction(id);
  const ops = useOutbox(actionLocalId(id));
  const online = useOnline();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [escalation, setEscalation] = useState('');

  const startOp = ops.find((o) => o.type === 'ACTION_START');
  const completeOp = ops.find((o) => o.type === 'ACTION_COMPLETE');
  const synced = ops.filter((o) => o.status === 'SYNCED').length;
  // Chaque confirmation du serveur rafraîchit la fiche et la liste.
  useEffect(() => {
    if (synced > 0) {
      void qc.invalidateQueries({ queryKey: ['action', id] });
      void qc.invalidateQueries({ queryKey: ['my-actions'] });
    }
  }, [synced, id, qc]);

  if (action.isPending)
    return (
      <p role="status" className="text-cecaw-gray-700 text-sm">
        Chargement…
      </p>
    );
  if (action.isError)
    return (
      <p role="alert" className="text-status-danger text-sm">
        {action.error instanceof ApiClientError ? action.error.message : 'Action indisponible.'}
      </p>
    );
  const a = action.data;
  const ref = { id: a.id, reference: a.reference };
  const canStart = a.allowedActions.includes('start') && !startOp && !completeOp;
  const canComplete = (a.allowedActions.includes('complete') || !!startOp) && !completeOp;
  const canEscalate = a.allowedActions.includes('escalate');

  const complete = async () => {
    setError(null);
    if (note.trim().length < 5) {
      setError('Décrivez ce qui a été fait (5 caractères minimum).');
      return;
    }
    setBusy(true);
    try {
      await queueActionComplete(ref, note.trim());
      setNote('');
    } finally {
      setBusy(false);
    }
  };

  const escalate = async () => {
    setError(null);
    if (escalation.trim().length < 3) {
      setError('Indiquez le motif de l’escalade.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.request<typeof a>(`/actions/${a.id}/escalate`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: { comment: escalation.trim() },
      });
      qc.setQueryData(['action', id], res);
      setEscalation('');
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Escalade impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex flex-col gap-4">
      <Link to="/actions" className="text-cecaw-blue-700 text-sm">
        ← Mes actions
      </Link>
      <header>
        <p className="text-cecaw-gray-700 font-mono text-xs">{a.reference}</p>
        <h1 className="text-cecaw-blue-900 text-lg font-bold">
          {ACTION_TYPE_LABELS[a.actionType]}
        </h1>
        <p className="text-sm font-semibold">
          {ACTION_STATUS_LABELS[a.status]}
          {a.escalatedAt && <span className="text-status-danger"> · escaladée</span>}
        </p>
      </header>

      <section className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
        <p>{a.description}</p>
        <p className={`mt-2 ${a.overdue ? 'text-status-danger font-semibold' : ''}`}>
          Échéance : {formatDateTimeDouala(a.dueAt)}
        </p>
        {a.clientLabel && <p className="text-cecaw-gray-700">Client : {a.clientLabel}</p>}
        {a.mission && (
          <Link to={`/missions/${a.mission.id}`} className="text-cecaw-blue-700 underline">
            Mission {a.mission.reference}
          </Link>
        )}
        {a.completionNote && (
          <p className="text-cecaw-gray-700 mt-2">Compte rendu : {a.completionNote}</p>
        )}
      </section>

      {(a as Offline<typeof a>).__offlineSince && (
        <p
          role="status"
          className="bg-cecaw-yellow-50 text-status-warning rounded-md px-3 py-2 text-xs"
        >
          Hors connexion : fiche affichée telle qu’enregistrée le{' '}
          {formatDateTimeDouala(new Date((a as Offline<typeof a>).__offlineSince!))}.
        </p>
      )}

      {ops.length > 0 && (
        <section className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
          <h2 className="mb-2 font-semibold">Suivi de la synchronisation</h2>
          <ul className="flex flex-col gap-1.5" aria-label="Opérations de l’action">
            {ops.map((o) => (
              <li key={o.opId} className="flex items-center justify-between gap-2">
                <span>
                  {o.type === 'ACTION_START' ? 'Démarrage' : 'Réalisation'}
                  <span className="text-cecaw-gray-500 ml-1 text-xs">
                    {formatDateTimeDouala(o.recordedAtDevice)}
                  </span>
                </span>
                <SyncBadge state={o.status} />
              </li>
            ))}
          </ul>
          {completeOp && (
            <div role="status" className="mt-2">
              {completeOp.status === 'SYNCED' ? (
                <p className="text-status-success font-semibold">
                  Réalisation transmise le {formatDateTimeDouala(completeOp.syncedAt!)}.
                </p>
              ) : completeOp.status === 'CONFLICT' || completeOp.status === 'SYNC_ERROR' ? (
                <>
                  <p className="text-status-danger font-semibold">
                    Réalisation NON transmise : {completeOp.lastError}
                  </p>
                  {completeOp.status === 'SYNC_ERROR' && (
                    <button
                      type="button"
                      className={`${btn} border-cecaw-blue-900 text-cecaw-blue-900 mt-2 border`}
                      onClick={() =>
                        void syncEngine.retry(completeOp.opId).then(() => requestSync(true))
                      }
                    >
                      Réessayer
                    </button>
                  )}
                </>
              ) : (
                <p className="text-status-warning font-semibold">
                  Réalisation enregistrée sur le téléphone, en attente d’envoi. Elle sera transmise
                  dès le retour du réseau.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="text-status-danger text-sm">
          {error}
        </p>
      )}

      {canStart && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void queueActionStart(ref)}
          className={`${btn} border-cecaw-blue-900 text-cecaw-blue-900 border bg-white`}
        >
          Démarrer l’action
        </button>
      )}

      {canComplete && (
        <section className="flex flex-col gap-2">
          <label htmlFor="note" className="text-sm font-medium">
            Compte rendu de réalisation
          </label>
          <textarea
            id="note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="border-cecaw-gray-300 min-h-24 rounded-md border bg-white p-2 text-sm"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void complete()}
            className={`${btn} bg-cecaw-blue-900 text-white`}
          >
            Déclarer l’action réalisée
          </button>
          <p className="text-cecaw-gray-500 text-xs">
            Fonctionne hors connexion : l’heure de réalisation est celle du téléphone. La
            vérification est faite ensuite par l’encadrement.
          </p>
        </section>
      )}

      {canEscalate && !completeOp && (
        <details className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
          <summary className="font-semibold">Signaler un blocage (escalade)</summary>
          <label htmlFor="escalation" className="mt-2 block text-sm">
            Motif
          </label>
          <textarea
            id="escalation"
            value={escalation}
            onChange={(e) => setEscalation(e.target.value)}
            className="border-cecaw-gray-300 mt-1 min-h-20 w-full rounded-md border p-2"
          />
          <button
            type="button"
            disabled={busy || !online}
            onClick={() => void escalate()}
            className={`${btn} border-status-danger text-status-danger mt-2 border`}
          >
            Escalader au chef d’agence
          </button>
          {!online && (
            <p className="text-cecaw-gray-500 mt-1 text-xs">L’escalade nécessite une connexion.</p>
          )}
        </details>
      )}

      <section className="border-cecaw-gray-300 rounded-lg border bg-white p-3 text-sm">
        <h2 className="mb-2 font-semibold">Historique</h2>
        <ol className="flex flex-col gap-1">
          {a.history.map((h) => (
            <li key={h.id}>
              <span className="font-medium">{ACTION_EVENT_LABELS[h.kind]}</span>{' '}
              <span className="text-cecaw-gray-500 text-xs">
                {formatDateTimeDouala(h.changedAt)} · {h.changedBy}
              </span>
              {h.comment && <div className="text-cecaw-gray-700 text-xs">{h.comment}</div>}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
