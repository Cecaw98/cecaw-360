// Mise en file des opérations terrain. Chaque action de l'agent est d'abord enregistrée
// localement (LOCAL_SAVED / PENDING_SYNC) avec son horodatage terminal, puis synchronisée.
import { type KeyProvider, seal, sealBytes } from './crypto';
import type { CecawDb, OperationType, OutboxOperation } from './db';

export interface EnqueueInput {
  type: OperationType;
  entityLocalId: string;
  label: string;
  method: 'POST' | 'PATCH';
  path: string;
  payload: Record<string, unknown>;
  dependsOn?: string[];
  recordedAtDevice: string;
  blob?: { data: ArrayBuffer; mimeType: string; fileName: string };
}

/** Ordre de création strictement croissant, même pour deux actions dans la même milliseconde. */
let lastCreatedAt = 0;
function nextCreatedAt() {
  lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 0.001);
  return lastCreatedAt;
}

export async function enqueue(
  db: CecawDb,
  keys: KeyProvider,
  input: EnqueueInput,
): Promise<OutboxOperation> {
  const opId = crypto.randomUUID();
  let blobId: string | undefined;
  if (input.blob) {
    blobId = crypto.randomUUID();
    await db.blobs.add({
      id: blobId,
      sealed: await sealBytes(keys, input.blob.data),
      mimeType: input.blob.mimeType,
      fileName: input.blob.fileName,
    });
  }
  const op: OutboxOperation = {
    opId,
    idempotencyKey: crypto.randomUUID(),
    type: input.type,
    entityLocalId: input.entityLocalId,
    label: input.label,
    method: input.method,
    path: input.path,
    payload: await seal(keys, input.payload),
    ...(blobId ? { blobId } : {}),
    recordedAtDevice: input.recordedAtDevice,
    createdAt: nextCreatedAt(),
    dependsOn: input.dependsOn ?? [],
    status: 'PENDING_SYNC',
    attempts: 0,
    nextAttemptAt: 0,
  };
  await db.outbox.add(op);
  return op;
}

/**
 * Sauvegarde de brouillon : une seule opération en attente par rapport ; la nouvelle remplace
 * la précédente non encore envoyée (le dernier état suffit, PATCH idempotent).
 */
export async function enqueueDraftSave(db: CecawDb, keys: KeyProvider, input: EnqueueInput) {
  const pending = await db.outbox
    .where('entityLocalId')
    .equals(input.entityLocalId)
    .filter((o) => o.type === 'REPORT_SAVE' && o.status === 'PENDING_SYNC')
    .toArray();
  await db.outbox.bulkDelete(pending.map((o) => o.opId));
  return enqueue(db, keys, input);
}
