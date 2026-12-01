import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type KeyProvider, generateKey, open } from './crypto';
import { CecawDb, purgeLocalData } from './db';
import { enqueue, enqueueDraftSave } from './outbox';
import { SyncEngine, type Transport, type TransportResult } from './sync-engine';

let db: CecawDb;
let keys: KeyProvider;

/** Serveur simulé : mémorise les clés d'idempotence comme l'API (une clé = une création). */
class FakeServer implements Transport {
  online = true;
  created = new Map<string, { id: string; path: string; body: unknown }>();
  responses: ((path: string) => TransportResult | null)[] = [];
  calls: string[] = [];

  async send(
    op: { idempotencyKey: string },
    path: string,
    body: unknown,
  ): Promise<TransportResult> {
    this.calls.push(path);
    if (!this.online) throw new TypeError('Failed to fetch');
    for (const r of this.responses) {
      const res = r(path);
      if (res) return res;
    }
    const existing = this.created.get(op.idempotencyKey);
    if (existing) return { ok: true, status: 201, body: { id: existing.id } };
    const id = crypto.randomUUID();
    this.created.set(op.idempotencyKey, { id, path, body });
    return { ok: true, status: 201, body: { id } };
  }
}

const startOp = (missionId = 'm1') =>
  enqueue(db, keys, {
    type: 'MISSION_START',
    entityLocalId: missionId,
    label: 'MIS-TEST',
    method: 'POST',
    path: `/missions/${missionId}/start`,
    payload: { startedAtDevice: '2026-12-17T08:00:00.000Z', gpsUnavailableReason: 'TIMEOUT' },
    recordedAtDevice: '2026-12-17T08:00:00.000Z',
  });

beforeEach(async () => {
  db = new CecawDb(`test-${crypto.randomUUID()}`);
  const key = await generateKey();
  keys = { getKey: async () => key };
});
afterEach(async () => {
  await db.delete();
});

describe('File hors connexion et synchronisation', () => {
  it('une opération créée hors ligne reste en attente, sans succès simulé', async () => {
    const server = new FakeServer();
    server.online = false;
    const op = await startOp();
    const report = await new SyncEngine(db, keys, server).sync();
    expect(report).toMatchObject({ synced: 0, pending: 1 });
    const stored = await db.outbox.get(op.opId);
    expect(stored).toMatchObject({ status: 'PENDING_SYNC', attempts: 1 });
    expect(stored!.lastError).toMatch(/injoignable/);
  });

  it('rejouée trois fois (réseau instable), elle ne crée qu’un objet côté serveur', async () => {
    const server = new FakeServer();
    const op = await startOp();
    const engine = new SyncEngine(db, keys, server);
    // Le serveur applique la requête mais la réponse se perd deux fois.
    let lost = 2;
    server.responses.push(() => {
      if (lost > 0) {
        lost -= 1;
        server.created.set(
          op.idempotencyKey,
          server.created.get(op.idempotencyKey) ?? { id: 'v1', path: '', body: null },
        );
        return { ok: false, status: 503, code: 'INTERNAL_ERROR', message: 'Indisponible' };
      }
      return null;
    });
    await engine.sync({ force: true });
    await engine.sync({ force: true });
    await engine.sync({ force: true });
    expect(server.calls).toHaveLength(3);
    expect(server.created.size).toBe(1);
    expect(await db.outbox.get(op.opId)).toMatchObject({ status: 'SYNCED', serverId: 'v1' });
  });

  it('respecte les dépendances et remplace les identifiants serveur', async () => {
    const server = new FakeServer();
    const start = await startOp();
    const create = await enqueue(db, keys, {
      type: 'REPORT_CREATE',
      entityLocalId: 'm1',
      label: 'MIS-TEST',
      method: 'POST',
      path: '/reports',
      payload: { missionId: 'm1', startedAtDevice: '2026-12-17T08:01:00.000Z', payload: {} },
      dependsOn: [start.opId],
      recordedAtDevice: '2026-12-17T08:01:00.000Z',
    });
    const checkOut = await enqueue(db, keys, {
      type: 'VISIT_CHECK_OUT',
      entityLocalId: 'm1',
      label: 'MIS-TEST',
      method: 'POST',
      path: `/visits/{op:${start.opId}}/check-out`,
      payload: { endedAtDevice: '2026-12-17T08:40:00.000Z', gpsUnavailableReason: 'TIMEOUT' },
      dependsOn: [start.opId],
      recordedAtDevice: '2026-12-17T08:40:00.000Z',
    });
    await new SyncEngine(db, keys, server).sync();
    const startServerId = (await db.outbox.get(start.opId))!.serverId;
    expect(server.calls).toEqual([
      '/missions/m1/start',
      '/reports',
      `/visits/${startServerId}/check-out`,
    ]);
    for (const id of [create.opId, checkOut.opId])
      expect((await db.outbox.get(id))!.status).toBe('SYNCED');
  });

  it('un conflit métier (409) est signalé en clair et bloque les opérations dépendantes', async () => {
    const server = new FakeServer();
    server.responses.push((p) =>
      p.endsWith('/start')
        ? { ok: false, status: 409, code: 'ILLEGAL_TRANSITION', message: 'Mission annulée.' }
        : null,
    );
    const start = await startOp();
    const create = await enqueue(db, keys, {
      type: 'REPORT_CREATE',
      entityLocalId: 'm1',
      label: 'MIS-TEST',
      method: 'POST',
      path: '/reports',
      payload: {},
      dependsOn: [start.opId],
      recordedAtDevice: '2026-12-17T08:01:00.000Z',
    });
    const report = await new SyncEngine(db, keys, server).sync();
    expect(report.conflicts).toBe(1);
    expect(await db.outbox.get(start.opId)).toMatchObject({
      status: 'CONFLICT',
      lastError: 'Démarrage refusé par le serveur : Mission annulée.',
    });
    expect((await db.outbox.get(create.opId))!.lastError).toMatch(/Bloquée/);
  });

  it('s’arrête sur 401 (reconnexion requise) sans perdre l’opération', async () => {
    const server = new FakeServer();
    server.responses.push(() => ({
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Session expirée.',
    }));
    const op = await startOp();
    const report = await new SyncEngine(db, keys, server).sync();
    expect(report.stoppedForAuth).toBe(true);
    expect((await db.outbox.get(op.opId))!.status).toBe('PENDING_SYNC');
  });

  it('une erreur de validation (400) passe en SYNC_ERROR sans rejeu automatique', async () => {
    const server = new FakeServer();
    server.responses.push(() => ({
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Formulaire incomplet.',
    }));
    const op = await startOp();
    const engine = new SyncEngine(db, keys, server);
    await engine.sync();
    await engine.sync({ force: true });
    expect(server.calls).toHaveLength(1);
    expect((await db.outbox.get(op.opId))!.status).toBe('SYNC_ERROR');
  });

  it('chiffre les charges utiles : aucune donnée lisible en clair dans la file', async () => {
    const op = await startOp();
    const raw = JSON.stringify(Object.values((await db.outbox.get(op.opId))!.payload).map(String));
    expect(raw).not.toContain('TIMEOUT');
    expect(await open<{ gpsUnavailableReason: string }>(keys, op.payload)).toMatchObject({
      gpsUnavailableReason: 'TIMEOUT',
    });
  });

  it('ne garde qu’une sauvegarde de brouillon en attente par rapport', async () => {
    const save = (text: string) =>
      enqueueDraftSave(db, keys, {
        type: 'REPORT_SAVE',
        entityLocalId: 'm1',
        label: 'MIS-TEST',
        method: 'PATCH',
        path: '/reports/x',
        payload: { payload: { observations: text } },
        recordedAtDevice: '2026-12-17T08:05:00.000Z',
      });
    await save('a');
    await save('b');
    expect(await db.outbox.where('type').equals('REPORT_SAVE').count()).toBe(1);
  });

  it('la purge efface données, file, photos et clé', async () => {
    await startOp();
    await purgeLocalData(db, { reset: () => undefined });
    expect(await db.outbox.count()).toBe(0);
    expect(await db.keys.count()).toBe(0);
  });

  it('action démarrée puis réalisée hors ligne : envoyées dans l’ordre, une seule fois (D-025)', async () => {
    const server = new FakeServer();
    server.online = false;
    const start = await enqueue(db, keys, {
      type: 'ACTION_START',
      entityLocalId: 'action:a1',
      label: 'ACT-TEST',
      method: 'POST',
      path: '/actions/a1/start',
      payload: { recordedAtDevice: '2026-12-17T09:00:00.000Z' },
      recordedAtDevice: '2026-12-17T09:00:00.000Z',
    });
    const complete = await enqueue(db, keys, {
      type: 'ACTION_COMPLETE',
      entityLocalId: 'action:a1',
      label: 'ACT-TEST',
      method: 'POST',
      path: '/actions/a1/complete',
      payload: { recordedAtDevice: '2026-12-17T09:30:00.000Z', note: 'Débiteur rappelé.' },
      dependsOn: [start.opId],
      recordedAtDevice: '2026-12-17T09:30:00.000Z',
    });
    const engine = new SyncEngine(db, keys, server);
    await engine.sync();
    expect((await db.outbox.get(complete.opId))!.status).toBe('PENDING_SYNC');
    server.online = true;
    server.calls = [];
    await engine.sync({ force: true });
    await engine.sync({ force: true });
    expect(server.calls).toEqual(['/actions/a1/start', '/actions/a1/complete']);
    expect(server.created.size).toBe(2);
    const sent = [...server.created.values()].find((c) => c.path.endsWith('/complete'))!;
    // Heure du terminal capturée à l'action, jamais à l'envoi.
    expect(sent.body).toMatchObject({ recordedAtDevice: '2026-12-17T09:30:00.000Z' });
    expect((await db.outbox.get(complete.opId))!.status).toBe('SYNCED');
  });

  it('une réalisation refusée par le serveur (action réaffectée, close) passe en conflit', async () => {
    const server = new FakeServer();
    server.responses.push((path) =>
      path.endsWith('/complete')
        ? { ok: false, status: 409, code: 'ILLEGAL_TRANSITION', message: 'l’action est clôturée.' }
        : null,
    );
    const op = await enqueue(db, keys, {
      type: 'ACTION_COMPLETE',
      entityLocalId: 'action:a2',
      label: 'ACT-TEST',
      method: 'POST',
      path: '/actions/a2/complete',
      payload: { recordedAtDevice: '2026-12-17T09:30:00.000Z', note: 'Fait.' },
      recordedAtDevice: '2026-12-17T09:30:00.000Z',
    });
    await new SyncEngine(db, keys, server).sync();
    const stored = await db.outbox.get(op.opId);
    expect(stored!.status).toBe('CONFLICT');
    expect(stored!.lastError).toMatch(/Réalisation de l’action refusée/);
  });

  it('une opération mise en file pendant une synchronisation est envoyée sans attendre la suivante', async () => {
    // Défaut constaté le 01/12 (scénario 4) : la soumission ajoutée pendant l'envoi de la fin de
    // visite restait « en attente » jusqu'au passage périodique (60 s), alors que le réseau est là.
    const server = new FakeServer();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const send = server.send.bind(server);
    server.send = async (op, path, body) => {
      if (path === '/missions/m1/start') await gate;
      return send(op, path, body);
    };
    await startOp('m1');
    const engine = new SyncEngine(db, keys, server);
    const first = engine.sync();
    await new Promise((r) => setTimeout(r, 20)); // la première synchronisation est en cours
    const late = await startOp('m2');
    const second = engine.sync(); // déclenchée par la mise en file
    release();
    await Promise.all([first, second]);
    expect((await db.outbox.get(late.opId))!.status).toBe('SYNCED');
    expect(server.calls).toEqual(['/missions/m1/start', '/missions/m2/start']);
  });
});
