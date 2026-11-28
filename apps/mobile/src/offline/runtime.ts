// Instance de synchronisation de l'application : transport HTTP réel, déclencheurs
// (retour du réseau, ouverture, intervalle, action manuelle) et cache de lecture hors connexion.
import { ApiClientError } from '@cecaw/shared';
import { api } from '@/services/api';
import { open, seal } from './crypto';
import { db, keyProvider, purgeLocalData } from './db';
import { SyncEngine, type Transport } from './sync-engine';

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

/** Lance une synchronisation si le réseau est disponible (sans attendre le résultat). */
export function requestSync(force = false) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  void syncEngine.sync({ force });
}

let started = false;
export function startSyncTriggers() {
  if (started) return;
  started = true;
  window.addEventListener('online', () => requestSync(true));
  window.setInterval(() => requestSync(), 60_000);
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
