// « Opérations en attente » (§4.13) : détail de chaque opération, état explicite, résolution.
import { formatDateTimeDouala } from '@cecaw/shared';
import { useState } from 'react';
import { SyncBadge } from '@/components/sync-badge';
import { db } from '@/offline/db';
import { useOutbox } from '@/offline/hooks';
import { requestSync, syncEngine } from '@/offline/runtime';
import { useOnline } from '@/services/device';

const TYPE_LABELS: Record<string, string> = {
  MISSION_START: 'Démarrage de visite',
  REPORT_CREATE: 'Ouverture du rapport',
  REPORT_SAVE: 'Sauvegarde du brouillon',
  EVIDENCE_UPLOAD: 'Photo',
  VISIT_CHECK_OUT: 'Fin de visite',
  REPORT_SUBMIT: 'Soumission du rapport',
  PROSPECT_CREATE: 'Nouveau prospect',
  ACTION_START: 'Démarrage d’une action',
  ACTION_COMPLETE: 'Réalisation d’une action',
};

export function SyncPage() {
  const ops = useOutbox();
  const online = useOnline();
  const [syncing, setSyncing] = useState(false);
  const pending = ops.filter((o) => o.status !== 'SYNCED');
  const done = ops.filter((o) => o.status === 'SYNCED').slice(0, 20);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-cecaw-blue-900 text-xl font-bold">Opérations en attente</h1>
      <p className="text-sm">
        {pending.length === 0
          ? 'Toutes vos opérations sont confirmées par le serveur.'
          : `${pending.length} opération(s) non encore confirmée(s) par le serveur.`}
      </p>
      <button
        type="button"
        disabled={!online || syncing || pending.length === 0}
        onClick={async () => {
          setSyncing(true);
          await syncEngine.sync({ force: true }).finally(() => setSyncing(false));
        }}
        className="bg-cecaw-blue-900 h-12 rounded-md font-semibold text-white disabled:opacity-60"
      >
        {!online
          ? 'Hors connexion : synchronisation impossible'
          : syncing
            ? 'Synchronisation…'
            : 'Synchroniser maintenant'}
      </button>

      <ul className="flex flex-col gap-2" aria-label="Opérations non confirmées">
        {pending.map((o) => (
          <li
            key={o.opId}
            className="border-cecaw-gray-300 flex flex-col gap-1 rounded-lg border bg-white p-3 text-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{TYPE_LABELS[o.type] ?? o.type}</span>
              <SyncBadge state={o.status} />
            </div>
            <span className="text-cecaw-gray-700">
              {o.label} · saisi le {formatDateTimeDouala(o.recordedAtDevice)} · {o.attempts}{' '}
              tentative(s)
            </span>
            {o.lastError && <span className="text-status-warning text-xs">{o.lastError}</span>}
            {(o.status === 'SYNC_ERROR' || o.status === 'CONFLICT') && (
              <div className="mt-1 grid grid-cols-2 gap-2">
                {o.status === 'SYNC_ERROR' && (
                  <button
                    type="button"
                    className="border-cecaw-blue-900 text-cecaw-blue-900 h-10 rounded-md border"
                    onClick={() => void syncEngine.retry(o.opId).then(() => requestSync(true))}
                  >
                    Réessayer
                  </button>
                )}
                <button
                  type="button"
                  className="border-status-danger text-status-danger h-10 rounded-md border"
                  onClick={async () => {
                    if (
                      window.confirm(
                        'Abandonner cette opération ? Elle ne sera jamais transmise au serveur.',
                      )
                    ) {
                      await db.outbox.delete(o.opId);
                    }
                  }}
                >
                  Abandonner
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {done.length > 0 && (
        <details>
          <summary className="text-cecaw-gray-700 cursor-pointer text-sm">
            Dernières opérations confirmées
          </summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs">
            {done.map((o) => (
              <li key={o.opId} className="flex justify-between">
                <span>
                  {TYPE_LABELS[o.type]} — {o.label}
                </span>
                <span>{o.syncedAt ? formatDateTimeDouala(o.syncedAt) : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
