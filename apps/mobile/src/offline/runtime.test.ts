import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { open } from './crypto';
import { db, keyProvider, purgeLocalData } from './db';
import { enqueue } from './outbox';
import { readSupervisionOutcomes, recordSupervisionStop } from './execution';
import {
  ensureLocalOwner,
  requestSync,
  synchronizeOwnedOutbox,
  startSyncTriggers,
  BACKGROUND_SYNC_TAG,
} from './runtime';
const mocks = vi.hoisted(() => ({ me: vi.fn(), request: vi.fn() }));
vi.mock('@/services/api', () => ({ api: mocks }));
const register = vi.fn().mockResolvedValue(undefined);
const nav = {
  onLine: true,
  serviceWorker: { getRegistration: vi.fn().mockResolvedValue({ sync: { register } }) },
};
async function pending() {
  return enqueue(db, keyProvider, {
    type: 'PROSPECT_CREATE',
    entityLocalId: crypto.randomUUID(),
    label: 'Prospect fictif',
    method: 'POST',
    path: '/prospects',
    payload: { firstName: 'Test' },
    recordedAtDevice: new Date().toISOString(),
  });
}
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('navigator', nav);
  nav.onLine = true;
  await purgeLocalData();
  await ensureLocalOwner('agent-a');
  mocks.me.mockResolvedValue({ user: { id: 'agent-a' } });
  mocks.request.mockResolvedValue({ id: 'server-id' });
});
afterEach(async () => {
  await purgeLocalData();
  vi.unstubAllGlobals();
});
describe('synchronisation automatique et identité', () => {
  it('conserve le résultat d’un passage hors connexion et sa clé de rejeu', async () => {
    nav.onLine = false;
    const visit = {
      missionId: 'mission-test',
      missionReference: 'MIS-DEMO-001',
      startOpId: 'start-op',
    } as Parameters<typeof recordSupervisionStop>[0];
    await recordSupervisionStop(visit, 'client-test', 'ABSENT');

    const operation = await db.outbox.orderBy('createdAt').last();
    expect(operation).toMatchObject({
      type: 'SUPERVISION_STOP',
      path: '/missions/mission-test/supervision-stops/client-test',
      dependsOn: ['start-op'],
      status: 'PENDING_SYNC',
    });
    expect(operation?.idempotencyKey).toMatch(/^[a-f0-9-]{36}$/);
    const payload = await open<{
      outcome: string;
      recordedAtDevice: string;
      offline: boolean;
    }>(keyProvider, operation!.payload);
    expect(payload).toEqual({
      outcome: 'ABSENT',
      recordedAtDevice: operation!.recordedAtDevice,
      offline: true,
    });
    expect(await readSupervisionOutcomes([operation!])).toEqual({ 'client-test': 'ABSENT' });
  });

  it('programme le service worker même hors réseau, puis envoie automatiquement au retour', async () => {
    const op = await pending();
    nav.onLine = false;
    requestSync(true);
    await vi.waitFor(() => expect(register).toHaveBeenCalledWith(BACKGROUND_SYNC_TAG));
    expect(mocks.request).not.toHaveBeenCalled();
    expect((await db.outbox.get(op.opId))?.status).toBe('PENDING_SYNC');
    nav.onLine = true;
    requestSync(true);
    await vi.waitFor(async () => expect((await db.outbox.get(op.opId))?.status).toBe('SYNCED'));
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });
  it('ne transmet pas la file sous le compte d’un autre agent', async () => {
    const op = await pending();
    mocks.me.mockResolvedValue({ user: { id: 'agent-b' } });
    expect((await synchronizeOwnedOutbox()).stoppedForAuth).toBe(true);
    expect(mocks.request).not.toHaveBeenCalled();
    expect((await db.outbox.get(op.opId))?.status).toBe('PENDING_SYNC');
  });
  it('la page et le service worker partagent un verrou et une seule transmission', async () => {
    let tail: Promise<unknown> = Promise.resolve();
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => {
      const next = tail.then(run);
      tail = next;
      return next;
    });
    vi.stubGlobal('navigator', { ...nav, locks: { request } });
    const op = await pending();
    await Promise.all([synchronizeOwnedOutbox(true), synchronizeOwnedOutbox(true)]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect((await db.outbox.get(op.opId))?.status).toBe('SYNCED');
  });
  it('retente sans changer la clé d’idempotence après une panne réseau', async () => {
    const op = await pending();
    mocks.request.mockRejectedValueOnce(new Error('network'));
    await synchronizeOwnedOutbox(true);
    expect((await db.outbox.get(op.opId))?.status).toBe('PENDING_SYNC');
    await synchronizeOwnedOutbox(true);
    expect((await db.outbox.get(op.opId))?.status).toBe('SYNCED');
    expect(mocks.request.mock.calls.map((c) => c[1].idempotencyKey)).toEqual([
      op.idempotencyKey,
      op.idempotencyKey,
    ]);
  });
  it('installe automatiquement les reprises sur réseau, focus, visibilité et intervalle', async () => {
    const win = new EventTarget() as EventTarget & { setInterval: typeof window.setInterval };
    win.setInterval = vi.fn().mockReturnValue(1);
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const worker = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', {
      ...nav,
      serviceWorker: Object.assign(worker, nav.serviceWorker, { ready: Promise.resolve() }),
    });
    startSyncTriggers();
    expect(win.setInterval).toHaveBeenCalledWith(expect.any(Function), 15000);
    const op = await pending();
    win.dispatchEvent(new Event('online'));
    await vi.waitFor(async () => expect((await db.outbox.get(op.opId))?.status).toBe('SYNCED'));
  });
});
