import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import {
  setupTestApp,
  teardown,
  login,
  get,
  post,
  type TestContext,
  type Session,
} from './helpers.js';
let ctx: TestContext;
let ait: Session;
let adf: Session;
let agent: Session;
const send = (
  s: Session | null,
  url: string,
  payload: unknown,
  method: 'POST' | 'PATCH' | 'PUT' = 'POST',
) => post(ctx.app, s, url, { payload, method });
beforeAll(async () => {
  ctx = await setupTestApp();
  ait = await login(ctx.app, 'AIT-01');
  adf = await login(ctx.app, 'ADF-01');
  agent = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));
describe('administration et Kanban projet', () => {
  it('refuse les visiteurs, agents et ?critures sans CSRF', async () => {
    expect((await get(ctx.app, null, '/api/v1/admin/project/tasks')).statusCode).toBe(401);
    expect((await get(ctx.app, agent, '/api/v1/admin/project/tasks')).statusCode).toBe(403);
    expect((await get(ctx.app, agent, '/api/v1/admin/settings')).statusCode).toBe(403);
    expect((await get(ctx.app, ait, '/api/v1/admin/settings')).statusCode).toBe(200);
    expect(
      (
        await post(ctx.app, ait, '/api/v1/admin/project/tasks', {
          csrf: false,
          payload: { title: 'Essai', idempotencyKey: randomUUID() },
        })
      ).statusCode,
    ).toBe(403);
  });
  it('modifie un seuil avec audit, détecte un écrasement concurrent et refuse les valeurs invalides', async () => {
    const list = await get(ctx.app, adf, '/api/v1/admin/settings');
    expect(list.statusCode).toBe(200);
    const revision = list
      .json()
      .items.find((x: { code: string }) => x.code === 'MAX_GPS_DISTANCE_METERS').revision;
    const old = list
      .json()
      .items.find((x: { code: string }) => x.code === 'MAX_GPS_DISTANCE_METERS').value;
    const url = '/api/v1/admin/settings/MAX_GPS_DISTANCE_METERS';
    expect(
      (
        await send(
          adf,
          url,
          {
            expectedRevision: revision,
            expectedValue: old,
            value: old + 1,
            reason: 'Essai de configuration',
          },
          'PUT',
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await send(
          adf,
          url,
          {
            expectedRevision: revision,
            expectedValue: old,
            value: old + 2,
            reason: 'Modification concurrente',
          },
          'PUT',
        )
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await send(
          adf,
          url,
          {
            expectedRevision: revision + 1,
            expectedValue: old + 1,
            value: -1,
            reason: 'Essai invalide',
          },
          'PUT',
        )
      ).statusCode,
    ).toBe(400);
    expect(
      await ctx.prisma.auditEvent.count({ where: { action: 'THRESHOLD_UPDATED' } }),
    ).toBeGreaterThan(0);
    expect(
      (
        await send(
          adf,
          url,
          {
            expectedRevision: revision + 1,
            expectedValue: old + 1,
            value: old,
            reason: 'Restauration du réglage de test',
          },
          'PUT',
        )
      ).statusCode,
    ).toBe(200);
  });
  it('crée une seule tâche lors de deux soumissions simultanées, puis refuse un rejeu différent', async () => {
    const body = {
      title: 'Recette du Kanban',
      description: 'Données de test',
      idempotencyKey: randomUUID(),
      dueDate: '2026-12-17',
    };
    const results = await Promise.all([
      send(ait, '/api/v1/admin/project/tasks', body),
      send(ait, '/api/v1/admin/project/tasks', body),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(results[0]!.json().id).toBe(results[1]!.json().id);
    expect(
      await ctx.prisma.projectTask.count({ where: { idempotencyKey: body.idempotencyKey } }),
    ).toBe(1);
    expect(results[0]!.json()).not.toHaveProperty('creationHash');
    expect(
      (await send(ait, '/api/v1/admin/project/tasks', { ...body, title: 'Autre tâche' }))
        .statusCode,
    ).toBe(409);
  });
  it('déplace une tâche, conserve la date et refuse une révision périmée', async () => {
    const created = (
      await send(adf, '/api/v1/admin/project/tasks', {
        title: 'Parcours terrain',
        idempotencyKey: randomUUID(),
        dueDate: '2026-12-17',
      })
    ).json();
    const url = `/api/v1/admin/project/tasks/${created.id}`;
    const changed = await send(
      adf,
      url,
      { status: 'IN_PROGRESS', revision: 1, reason: 'Développement démarré' },
      'PATCH',
    );
    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toMatchObject({
      status: 'IN_PROGRESS',
      revision: 2,
      dueDate: '2026-12-17',
    });
    expect(
      (await send(adf, url, { status: 'DONE', revision: 1, reason: 'Ancienne révision' }, 'PATCH'))
        .statusCode,
    ).toBe(409);
    const list = await get(
      ctx.app,
      ait,
      '/api/v1/admin/project/tasks?status=IN_PROGRESS&pageSize=1',
    );
    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);
    expect(list.json().total).toBeGreaterThan(0);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { entityId: created.id, action: 'PROJECT_TASK_UPDATED' },
      }),
    ).toBe(1);
  });
});
