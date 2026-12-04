// Base locale unique « cecaw360 » (Dexie / IndexedDB). Toute évolution du schéma = nouvelle
// version Dexie avec migration ; les brouillons ne sont jamais supprimés silencieusement.
import type { SyncState } from '@cecaw/shared';
import Dexie, { type EntityTable } from 'dexie';
import { type KeyProvider, type Sealed, generateKey } from './crypto';

export const OPERATION_TYPES = [
  'MISSION_START',
  'REPORT_CREATE',
  'REPORT_SAVE',
  'SUPERVISION_STOP',
  'EVIDENCE_UPLOAD',
  'VISIT_CHECK_OUT',
  'REPORT_SUBMIT',
  'PROSPECT_CREATE',
  'CLIENT_LOCATIONS_CREATE',
  // D-041 : garanties et cautions déclarées sur le terrain.
  'GUARANTEE_CREATE',
  'GUARANTOR_CREATE',
  'ACTION_START',
  'ACTION_COMPLETE',
] as const;
export type OperationType = (typeof OPERATION_TYPES)[number];

/** Opération en file. La charge utile est chiffrée ; les métadonnées restent lisibles pour l'écran de suivi. */
export interface OutboxOperation {
  opId: string;
  /** Généré une fois à la création, réutilisé à chaque tentative (règle 9). */
  idempotencyKey: string;
  type: OperationType;
  /** Objet local concerné (mission pour le parcours de visite, prospect local sinon). */
  entityLocalId: string;
  /** Libellé affiché (référence de mission, nom du prospect). */
  label: string;
  method: 'POST' | 'PATCH';
  /** Chemin d'API ; `{op:<opId>}` est remplacé par l'identifiant serveur de l'opération citée. */
  path: string;
  payload: Sealed;
  /** Photo : identifiant du binaire chiffré dans `blobs`. */
  blobId?: string;
  /** Horodatage terminal capturé AU MOMENT DE L'ACTION (jamais à l'envoi). */
  recordedAtDevice: string;
  createdAt: number;
  dependsOn: string[];
  status: SyncState;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  serverId?: string;
  syncedAt?: string;
}

/** État local du parcours de visite d'une mission (brouillon chiffré). */
export interface LocalVisit {
  missionId: string;
  missionReference: string;
  formCode: string;
  formVersion: number;
  payload: Sealed;
  startedAtDevice: string;
  endedAtDevice?: string;
  submittedAtDevice?: string;
  startOpId: string;
  reportOpId: string;
  checkOutOpId?: string;
  submitOpId?: string;
  photoOpIds: string[];
  updatedAt: number;
}

export interface CacheEntry {
  key: string;
  value: Sealed;
  storedAt: number;
}

export interface BlobEntry {
  id: string;
  sealed: Sealed;
  mimeType: string;
  fileName: string;
}

export interface KeyEntry {
  id: 'local';
  key: CryptoKey;
}

export class CecawDb extends Dexie {
  outbox!: EntityTable<OutboxOperation, 'opId'>;
  visits!: EntityTable<LocalVisit, 'missionId'>;
  cache!: EntityTable<CacheEntry, 'key'>;
  blobs!: EntityTable<BlobEntry, 'id'>;
  keys!: EntityTable<KeyEntry, 'id'>;

  constructor(name = 'cecaw360') {
    super(name);
    this.version(1).stores({
      outbox: 'opId, status, createdAt, entityLocalId, type',
      visits: 'missionId, updatedAt',
      cache: 'key, storedAt',
      blobs: 'id',
      keys: 'id',
    });
  }
}

export const db = new CecawDb();

/** Fournisseur de clé : clé non extractible créée à la première utilisation, conservée en base. */
export function dbKeyProvider(database: CecawDb): KeyProvider & { reset(): void } {
  let pending: Promise<CryptoKey> | null = null;
  return {
    reset() {
      pending = null;
    },
    getKey() {
      pending ??= (async () => {
        const existing = await database.keys.get('local');
        if (existing) return existing.key;
        // WebCrypto ne doit pas être attendu au milieu d’une transaction IndexedDB :
        // celle-ci pourrait se fermer avant le retour de generateKey().
        const generated = await generateKey();
        return database.transaction('rw', database.keys, async () => {
          const concurrent = await database.keys.get('local');
          if (concurrent) return concurrent.key;
          await database.keys.put({ id: 'local', key: generated });
          return generated;
        });
      })().catch((error) => {
        pending = null;
        throw error;
      });
      return pending;
    },
  };
}

export const keyProvider = dbKeyProvider(db);

/** Opérations qui ne sont pas encore confirmées par le serveur. */
export async function unsyncedCount(database: CecawDb = db): Promise<number> {
  return database.outbox.where('status').notEqual('SYNCED').count();
}

/** Purge complète du terminal (déconnexion) : données, file, photos ET clé. */
export async function purgeLocalData(
  database: CecawDb = db,
  keys: { reset(): void } = keyProvider,
) {
  await database.transaction(
    'rw',
    [database.outbox, database.visits, database.cache, database.blobs, database.keys],
    async () => {
      await Promise.all([
        database.outbox.clear(),
        database.visits.clear(),
        database.cache.clear(),
        database.blobs.clear(),
        database.keys.clear(),
      ]);
    },
  );
  keys.reset();
}
