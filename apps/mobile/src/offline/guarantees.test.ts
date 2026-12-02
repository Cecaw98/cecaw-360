// D-041 : déclaration d'une garantie ou d'une caution hors connexion — file chiffrée, horodatage de
// saisie conservé, envoi au retour du réseau avec la même clé d'idempotence.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, purgeLocalData } from './db';
import { declareGuaranteeOffline } from './execution';
import { ensureLocalOwner, synchronizeOwnedOutbox } from './runtime';

const mocks = vi.hoisted(() => ({ me: vi.fn(), request: vi.fn() }));
vi.mock('@/services/api', () => ({ api: mocks }));
const nav = {
  onLine: false,
  serviceWorker: {
    getRegistration: vi.fn().mockResolvedValue({ sync: { register: vi.fn() } }),
  },
};
const LOAN = '5b0c3a0e-6c8f-4a51-9f63-0b9a8b2f7c11';

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('navigator', nav);
  nav.onLine = false;
  await purgeLocalData();
  await ensureLocalOwner('agent-a');
  mocks.me.mockResolvedValue({ user: { id: 'agent-a' } });
  mocks.request.mockResolvedValue({ id: 'server-id' });
});
afterEach(async () => {
  await purgeLocalData();
  vi.unstubAllGlobals();
});

describe('déclaration terrain hors connexion (D-041)', () => {
  it('caution saisie hors ligne : en attente, chiffrée, puis envoyée une seule fois au retour', async () => {
    const recordedAtDevice = '2026-12-02T08:15:00.000Z';
    await declareGuaranteeOffline(LOAN, 'Dossier CB-TEST', {
      kind: 'GUARANTOR',
      body: { recordedAtDevice, name: 'Caution fictive HORS-LIGNE', phone: '+237 000 000 009' },
    });
    const [op] = await db.outbox.toArray();
    expect(op).toMatchObject({
      type: 'GUARANTOR_CREATE',
      method: 'POST',
      path: `/loans/${LOAN}/guarantors`,
      recordedAtDevice,
    });
    expect(op!.status).not.toBe('SYNCED');
    // Charge utile chiffrée : ni le nom ni le téléphone en clair dans IndexedDB.
    expect(JSON.stringify(op)).not.toContain('HORS-LIGNE');
    expect(JSON.stringify(op)).not.toContain('000 009');
    expect(mocks.request).not.toHaveBeenCalled();

    nav.onLine = true;
    await synchronizeOwnedOutbox(true);
    expect((await db.outbox.get(op!.opId))?.status).toBe('SYNCED');
    expect(mocks.request).toHaveBeenCalledTimes(1);
    const [path, options] = mocks.request.mock.calls[0]!;
    expect(path).toBe(`/loans/${LOAN}/guarantors`);
    expect(options.idempotencyKey).toBe(op!.idempotencyKey);
    expect(options.body).toMatchObject({
      recordedAtDevice,
      offlineQueued: true,
      name: 'Caution fictive HORS-LIGNE',
      locations: [],
    });
  });

  it('garantie invalide refusée localement, rien n’est mis en file', async () => {
    await expect(
      declareGuaranteeOffline(LOAN, 'Dossier CB-TEST', {
        kind: 'GUARANTEE',
        body: { recordedAtDevice: new Date().toISOString(), guaranteeType: '' },
      }),
    ).rejects.toThrow();
    expect(await db.outbox.count()).toBe(0);
  });
});
