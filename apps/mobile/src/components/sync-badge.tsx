import type { SyncState } from '@cecaw/shared';

/** États explicites (§4.13). « Synchronisé » n'apparaît qu'après confirmation du serveur. */
export const SYNC_LABELS: Record<SyncState, string> = {
  LOCAL_SAVED: 'Enregistré sur le téléphone',
  PENDING_SYNC: 'En attente d’envoi',
  SYNCING: 'Synchronisation…',
  SYNCED: 'Synchronisé',
  SYNC_ERROR: 'Erreur',
  CONFLICT: 'Conflit',
};

const TONE: Record<SyncState, string> = {
  LOCAL_SAVED: 'bg-cecaw-gray-100 text-cecaw-gray-700',
  PENDING_SYNC: 'bg-cecaw-yellow-50 text-status-warning',
  SYNCING: 'bg-cecaw-blue-50 text-cecaw-blue-900',
  SYNCED: 'bg-green-50 text-status-success',
  SYNC_ERROR: 'bg-red-50 text-status-danger',
  CONFLICT: 'bg-red-50 text-status-danger',
};

export function SyncBadge({ state }: { state: SyncState }) {
  return (
    <span
      data-sync-state={state}
      className={`rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[state]}`}
    >
      {SYNC_LABELS[state]}
    </span>
  );
}
