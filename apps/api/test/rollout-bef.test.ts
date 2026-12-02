import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, it, expect } from 'vitest';
import {
  get,
  post,
  login,
  setupTestApp,
  teardown,
  type TestContext,
  type Session,
} from './helpers.js';
let ctx: TestContext;
let itAdmin: Session;
let supervisor: Session;
let agent: Session;
let agencyId: string | null = null;
let regionId: string;
beforeAll(async () => {
  ctx = await setupTestApp();
  itAdmin = await login(ctx.app, 'AIT-01');
  supervisor = await login(ctx.app, 'SUP-01');
  agent = await login(ctx.app, 'AGT-001');
  regionId = (await ctx.prisma.region.findFirstOrThrow()).id;
});
afterAll(async () => {
  if (agencyId) {
    await ctx.prisma.userAgencyScope.deleteMany({ where: { agencyId } });
    await ctx.prisma.agency.delete({ where: { id: agencyId } });
  }
  await teardown(ctx);
});
const send = (s: Session, path: string, payload: unknown, key = randomUUID()) =>
  post(ctx.app, s, path, { payload, headers: { 'idempotency-key': key } });
it('crée une agence une seule fois, attribue seulement son créateur et refuse les autres profils', async () => {
  const body = {
    code: 'TEST-' + randomUUID().slice(0, 8).toUpperCase(),
    name: 'Agence fictive de recette',
    regionId,
    city: 'Ville fictive',
    reason: 'Création pour recette automatisée',
  };
  const key = randomUUID();
  const before = (await get(ctx.app, supervisor, '/api/v1/agencies'))
    .json()
    .items.map((a: { id: string }) => a.id);
  const r = await send(itAdmin, '/api/v1/admin/agencies', body, key);
  expect(r.statusCode, r.body).toBe(201);
  agencyId = r.json().id;
  const replay = await send(itAdmin, '/api/v1/admin/agencies', body, key);
  expect(replay.statusCode, replay.body).toBe(201);
  expect(replay.json().id).toBe(agencyId);
  expect((await send(itAdmin, '/api/v1/admin/agencies', body)).statusCode).toBe(409);
  expect((await send(supervisor, '/api/v1/admin/agencies', body)).statusCode).toBe(403);
  expect((await send(agent, '/api/v1/admin/agencies', body)).statusCode).toBe(403);
  expect((await get(ctx.app, supervisor, `/api/v1/agencies/${agencyId}`)).statusCode).toBe(404);
  expect((await get(ctx.app, itAdmin, `/api/v1/agencies/${agencyId}`)).statusCode).toBe(200);
  expect(
    (await get(ctx.app, supervisor, '/api/v1/agencies'))
      .json()
      .items.map((a: { id: string }) => a.id),
  ).toEqual(before);
  expect(
    await ctx.prisma.auditEvent.count({ where: { action: 'AGENCY_CREATED', entityId: agencyId } }),
  ).toBe(1);
});
it('contrôle région, CSRF et permission globale de création', async () => {
  const body = {
    code: 'TEST-' + randomUUID().slice(0, 8).toUpperCase(),
    name: 'Agence fictive invalide',
    regionId: randomUUID(),
    reason: 'Recette région invalide',
  };
  expect((await send(itAdmin, '/api/v1/admin/agencies', body)).statusCode).toBe(404);
  expect((await get(ctx.app, supervisor, '/api/v1/admin/regions')).statusCode).toBe(403);
  expect(
    (
      await post(ctx.app, itAdmin, '/api/v1/admin/agencies', {
        csrf: false,
        payload: body,
        headers: { 'idempotency-key': randomUUID() },
      })
    ).statusCode,
  ).toBe(403);
});
it('paramètres : vraie révision anti-écrasement, bornes et effet sur la période d’analyse', async () => {
  const path = '/api/v1/admin/settings/DEFAULT_ANALYSIS_PERIOD_DAYS';
  const item = (await get(ctx.app, itAdmin, '/api/v1/admin/settings'))
    .json()
    .items.find((i: { code: string }) => i.code === 'DEFAULT_ANALYSIS_PERIOD_DAYS');
  let current = item;
  const put = async (value: number, revision = current.revision, expected = current.value) =>
    post(ctx.app, itAdmin, path, {
      method: 'PUT',
      payload: {
        value,
        expectedRevision: revision,
        expectedValue: expected,
        reason: 'Recette du paramétrage pilotage',
      },
    });
  try {
    const a = await put(14);
    expect(a.statusCode, a.body).toBe(200);
    current = a.json();
    expect(current.revision).toBe(item.revision + 1);
    expect(
      (await get(ctx.app, agent, '/api/v1/settings/business-defaults')).json().analysisPeriodDays,
    ).toBe(14);
    const k = (await get(ctx.app, itAdmin, '/api/v1/dashboard/kpis')).json();
    expect(Date.parse(k.items[0].period.to) - Date.parse(k.items[0].period.from)).toBe(
      14 * 86400000,
    );
    expect((await put(367)).statusCode).toBe(400);
    const b = await put(item.value);
    expect(b.statusCode, b.body).toBe(200);
    current = b.json();
    expect((await put(15, item.revision, item.value)).statusCode).toBe(409);
  } finally {
    if (current.value !== item.value) {
      const restore = await put(item.value);
      expect(restore.statusCode, restore.body).toBe(200);
    }
  }
});
