// Instance de synchronisation de l'application : transport HTTP réel, déclencheurs
// (retour du réseau, ouverture, intervalle, action manuelle) et cache de lecture hors connexion.
import { ApiClientError } from '@cecaw/shared';
import { api } from '@/services/api';
import { open, seal } from './crypto';
import { db, keyProvider, purgeLocalData } from './db';
import { SyncEngine, type SyncReport, type Transport } from './sync-engine';

const transport: Transport = {
  async send(op, path, body) {
    try {
      const res = await api.request<unknown>(path, {
        method: op.method,
        body,
        ...(op.method === 'POST' ? { idempotencyKey: op.idempotencyKey } : {}),
      });
      return { ok: true, status: 200, body: res };
    } catch (error) {
      if (error instanceof ApiClientError) {
        return {
          ok: false,
          status: error.status,
          code: error.code,
          message: error.message,
          details: error.details,
        };
      }
      return { ok: false, status: 0, code: 'NETWORK_ERROR', message: 'Serveur injoignable.' };
    }
  },
};

export const syncEngine = new SyncEngine(db, keyProvider, transport);

export const BACKGROUND_SYNC_TAG = 'cecaw360-outbox';
const SYNC_LOCK = 'cecaw360-outbox-sync';
const emptyReport = (): SyncReport => ({
  synced: 0,
  pending: 0,
  conflicts: 0,
  errors: 0,
  stoppedForAuth: false,
});

/** Partagé par la page et le service worker. Ne transmet jamais la file d’un autre compte. */
export async function synchronizeOwnedOutbox(force = false): Promise<SyncReport> {
  const run = async () => {
    const count = await db.outbox.where('status').anyOf('PENDING_SYNC', 'SYNCING').count();
    if (!count) return emptyReport();
    const entry = await db.cache.get(OWNER_KEY);
    const owner = entry ? await open<string>(keyProvider, entry.value).catch(() => null) : null;
    if (!owner) return { ...emptyReport(), pending: count, stoppedForAuth: true };
    try {
      // Le service worker récupère ainsi le CSRF en mémoire, sans stocker de jeton sur le terminal.
      const session = await api.me();
      if (!session || session.user.id !== owner) {
        await db.outbox.where('status').anyOf('PENDING_SYNC', 'SYNCING').modify({
          status: 'PENDING_SYNC',
          lastError:
            'Session absente ou différente : reconnectez-vous avec le compte ayant effectué la saisie.',
        });
        return { ...emptyReport(), pending: count, stoppedForAuth: true };
      }
      return await syncEngine.sync({ force });
    } catch {
      return { ...emptyReport(), pending: count };
    }
  };
  // Sérialise la page, les autres onglets et le service worker. L’idempotence API reste la garantie finale.
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request(SYNC_LOCK, run)
    : run();
}

type BackgroundRegistration = ServiceWorkerRegistration & {
  sync?: { register(tag: string): Promise<void> };
};
function registerBackgroundSync() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void db.outbox
    .where('status')
    .anyOf('PENDING_SYNC', 'SYNCING')
    .count()
    .then((count) => (count ? navigator.serviceWorker.getRegistration() : undefined))
    .then(async (registration) => {
      const worker = registration as BackgroundRegistration | undefined;
      if (worker?.sync) await worker.sync.register(BACKGROUND_SYNC_TAG);
    })
    .catch(() => {
      /* Navigateur non compatible : déclencheurs automatiques de la page maintenus. */
    });
}
/** Aucun clic nécessaire : appel à chaque saisie, même hors réseau pour programmer l’arrière-plan. */
export function requestSync(force = false) {
  registerBackgroundSync();
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  void synchronizeOwnedOutbox(force).catch(() => {
    /* La file durable sera reprise automatiquement. */
  });
}
let started = false;
export function startSyncTriggers() {
  if (started) return;
  started = true;
  window.addEventListener('online', () => requestSync(true));
  window.addEventListener('focus', () => requestSync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync();
  });
  window.setInterval(() => requestSync(), 15_000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => requestSync(true));
    void navigator.serviceWorker.ready.then(() => requestSync(true));
  }
  requestSync(true);
}

// --- Propriétaire des données locales : un autre agent ne voit jamais les données d'un collègue.
const OWNER_KEY = 'owner';

export async function ensureLocalOwner(userId: string) {
  const entry = await db.cache.get(OWNER_KEY);
  const owner = entry ? await open<string>(keyProvider, entry.value).catch(() => null) : null;
  if (owner && owner !== userId) await purgeLocalData();
  if (owner !== userId)
    await db.cache.put({
      key: OWNER_KEY,
      value: await seal(keyProvider, userId),
      storedAt: Date.now(),
    });
}

// --- Lecture avec repli sur le cache chiffré (missions du jour, fiches minimales) ---------------
export async function cachedRequest<T>(
  cacheKey: string,
  path: string,
): Promise<T & { __offlineSince?: number }> {
  try {
    const data = await api.request<T>(path);
    await db.cache.put({
      key: cacheKey,
      value: await seal(keyProvider, data),
      storedAt: Date.now(),
    });
    return data as T & { __offlineSince?: number };
  } catch (error) {
    if (error instanceof ApiClientError && error.code === 'NETWORK_ERROR') {
      const entry = await db.cache.get(cacheKey);
      if (entry)
        return { ...(await open<T>(keyProvider, entry.value)), __offlineSince: entry.storedAt };
    }
    throw error;
  }
}
