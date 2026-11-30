// Suivi des actions sur le terrain, hors connexion (D-025, règle 9) : démarrer et déclarer la
// réalisation sont d'abord ENREGISTRÉS sur le téléphone avec l'heure du terminal, puis envoyés
// avec une Idempotency-Key ; rien n'est présenté comme « transmis » avant la confirmation.
import { db, keyProvider } from './db';
import { enqueue } from './outbox';
import { requestSync } from './runtime';

const nowIso = () => new Date().toISOString();

/** Identifiant local des opérations d'une action (écran de suivi, dépendances). */
export const actionLocalId = (actionId: string) => `action:${actionId}`;

export async function queueActionStart(action: { id: string; reference: string }) {
  const at = nowIso();
  const op = await enqueue(db, keyProvider, {
    type: 'ACTION_START',
    entityLocalId: actionLocalId(action.id),
    label: action.reference,
    method: 'POST',
    path: `/actions/${action.id}/start`,
    payload: { recordedAtDevice: at },
    recordedAtDevice: at,
  });
  requestSync(true);
  return op;
}

export async function queueActionComplete(action: { id: string; reference: string }, note: string) {
  const at = nowIso();
  // Le démarrage éventuellement en attente part d'abord : l'ordre du terrain est conservé.
  const pendingStart = await db.outbox
    .where('entityLocalId')
    .equals(actionLocalId(action.id))
    .filter((o) => o.type === 'ACTION_START' && o.status !== 'SYNCED')
    .first();
  const op = await enqueue(db, keyProvider, {
    type: 'ACTION_COMPLETE',
    entityLocalId: actionLocalId(action.id),
    label: action.reference,
    method: 'POST',
    path: `/actions/${action.id}/complete`,
    payload: { recordedAtDevice: at, note },
    dependsOn: pendingStart ? [pendingStart.opId] : [],
    recordedAtDevice: at,
  });
  requestSync(true);
  return op;
}
