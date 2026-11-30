// Module 3 — Recouvrement : couverture des débiteurs et promesses de paiement
// (F-018, F-019, F-020, T08, T09, D-002, D-006, D-019, D-026).
// Jeu de données neuf (base de test vidée puis regénérée) : les chiffres exacts du jeu
// pédagogique ne doivent pas dépendre des autres campagnes de tests.
import { randomUUID } from 'node:crypto';
import { doualaDayKey } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  get,
  login,
  post,
  setupTestApp,
  teardown,
  type Session,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let sup02: Session;
let rec01: Session;
let ctl01: Session;
let agt001: Session;
const ids = {} as Record<'AG01' | 'REC01' | 'RECOVERY_VISIT', string>;
const GPS = { latitude: 4.05, longitude: 9.7, accuracyMeters: 10 };
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const key = () => randomUUID();

function send(session: Session, url: string, payload: unknown, k = key()) {
  return post(ctx.app, session, url, { payload, headers: { 'idempotency-key': k } });
}

interface DebtorRow {
  clientId: string;
  coverage: 'CONTACTED' | 'ATTEMPT_ONLY' | 'WITHOUT_ACTION';
  interventions: number;
  agency: { id: string };
  loans: unknown[];
}

async function coverage(session: Session, query = '') {
  const res = await get(ctx.app, session, `/api/v1/recovery/coverage${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}

async function debtors(session: Session, query: string): Promise<DebtorRow[]> {
  const res = await get(ctx.app, session, `/api/v1/recovery/debtors?pageSize=100&${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().items;
}

/** Visite de recouvrement complète par REC-01 chez un débiteur d'AG-01. */
async function recoveryVisit(clientId: string, payload: Record<string, unknown>) {
  const m = await send(sup01, '/api/v1/missions', {
    missionTypeId: ids.RECOVERY_VISIT,
    title: `Recouvrement ${randomUUID().slice(0, 6)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: clientId,
    assignedToId: ids.REC01,
    scheduledStartAt: minutesAgo(90),
    scheduledEndAt: minutesAgo(30),
    duplicateJustification: 'Test',
  });
  expect(m.statusCode, m.body).toBe(201);
  const missionId = m.json().id as string;
  const start = await send(rec01, `/api/v1/missions/${missionId}/start`, {
    startedAtDevice: minutesAgo(40),
    gps: { ...GPS, capturedAtDevice: minutesAgo(40) },
  });
  expect(start.statusCode, start.body).toBe(201);
  const report = await send(rec01, '/api/v1/reports', {
    missionId,
    startedAtDevice: minutesAgo(39),
    payload: {},
  });
  await send(rec01, `/api/v1/visits/${start.json().id}/check-out`, {
    endedAtDevice: minutesAgo(10),
    gps: { ...GPS, capturedAtDevice: minutesAgo(10) },
  });
  const submit = await send(rec01, `/api/v1/reports/${report.json().id}/submit`, {
    payload: {
      visitOutcome: payload.contactEffective ? 'DONE' : 'ABSENT',
      personMet: payload.contactEffective ? 'CLIENT' : 'NEIGHBOUR',
      observations: 'Visite de recouvrement (test).',
      contactAttempted: true,
      nextRecoveryAction: 'NONE',
      ...payload,
    },
    recordedAtDevice: minutesAgo(5),
  });
  expect(submit.statusCode, submit.body).toBe(200);
  return missionId;
}

beforeAll(async () => {
  ctx = await setupTestApp({ fresh: true });
  const p = ctx.prisma;
  ids.AG01 = (await p.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ids.REC01 = (await p.user.findUniqueOrThrow({ where: { employeeCode: 'REC-01' } })).id;
  ids.RECOVERY_VISIT = (
    await p.missionType.findUniqueOrThrow({ where: { code: 'RECOVERY_VISIT' } })
  ).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
  sup02 = await login(ctx.app, 'SUP-02');
  rec01 = await login(ctx.app, 'REC-01');
  ctl01 = await login(ctx.app, 'CTL-01');
  agt001 = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));

describe('Couverture des débiteurs (F-020, D-006, D-019)', () => {
  it('retrouve exactement le jeu pédagogique : 62,5 % / 40 % / 45, calculé depuis la base', async () => {
    const c = await coverage(dg);
    expect(c.state).toBe('OK');
    expect(c.population).toBe(120);
    expect(c.withAction).toBe(75);
    expect(c.contacted).toBe(48);
    expect(c.attemptOnly).toBe(27);
    expect(c.withoutAction).toBe(45);
    expect(c.coverageRate).toMatchObject({
      state: 'OK',
      value: 62.5,
      numerator: 75,
      denominator: 120,
    });
    expect(c.contactRate).toMatchObject({
      state: 'OK',
      value: 40,
      numerator: 48,
      denominator: 120,
    });
    // Snapshot et période affichés séparément.
    expect(c.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(c.period.days).toBe(30);
  });

  it('compte chaque débiteur une seule fois malgré plusieurs crédits et plusieurs visites', async () => {
    const latest = (await coverage(dg)).snapshotDate as string;
    const rows = await ctx.prisma.debtorSnapshot.count({
      where: { snapshotDate: new Date(`${latest}T00:00:00Z`) },
    });
    expect(rows).toBeGreaterThan(120);
    const list = await debtors(dg, 'coverage=WITH_ACTION');
    expect(list).toHaveLength(75);
    expect(list.some((d) => d.interventions >= 2)).toBe(true);
    expect(list.some((d) => d.loans.length >= 2)).toBe(true);
    expect(await debtors(dg, 'coverage=WITHOUT_ACTION')).toHaveLength(45);
  });

  it('ne mélange jamais deux snapshots, et signale l’agence sans snapshot', async () => {
    const dates = await ctx.prisma.debtorSnapshot.findMany({
      distinct: ['snapshotDate'],
      select: { snapshotDate: true },
      orderBy: { snapshotDate: 'asc' },
    });
    expect(dates.length).toBe(6);
    const older = dates[0]!.snapshotDate.toISOString().slice(0, 10);
    const distinct = await ctx.prisma.debtorSnapshot.findMany({
      where: { snapshotDate: dates[0]!.snapshotDate },
      distinct: ['clientId'],
      select: { clientId: true },
    });
    const c = await coverage(dg, `?snapshotDate=${older}`);
    expect(c.snapshotDate).toBe(older);
    expect(c.population).toBe(distinct.length);
    const ag06 = await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-06' } });
    const row = (await coverage(dg)).byAgency.find(
      (a: { agency: { id: string } }) => a.agency.id === ag06.id,
    );
    const withoutSnapshot = [row];
    expect(row.state).toBe('DONNEES_NON_DISPONIBLES');
    expect(withoutSnapshot[0].coverageRate.value).toBeNull();
  });

  it('filtre par périmètre d’agence : les agrégats suivent les mêmes droits que les listes', async () => {
    const latest = (await coverage(dg)).snapshotDate as string;
    const ag01 = await ctx.prisma.debtorSnapshot.findMany({
      where: { snapshotDate: new Date(`${latest}T00:00:00Z`), agencyId: ids.AG01 },
      distinct: ['clientId'],
      select: { clientId: true },
    });
    const c = await coverage(sup01);
    expect(c.population).toBe(ag01.length);
    expect(c.byAgency).toHaveLength(1);
    // Demander une autre agence ne l'ajoute pas au périmètre (intersection, jamais union).
    const other = await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } });
    expect((await coverage(sup01, `?agencyId=${other.id}`)).byAgency).toHaveLength(0);
    expect((await get(ctx.app, agt001, '/api/v1/recovery/coverage')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/recovery/coverage')).statusCode).toBe(401);
  });
});

describe('T09 : absence de double comptage (tentative ≠ contact)', () => {
  it('une nouvelle visite chez un débiteur déjà contacté ne change rien', async () => {
    const before = await coverage(dg);
    const [contacted] = (await debtors(sup01, 'coverage=CONTACTED')).filter(
      (d) => d.agency.id === ids.AG01,
    );
    await recoveryVisit(contacted!.clientId, { contactEffective: true, promiseMade: false });
    const after = await coverage(dg);
    expect(after.withAction).toBe(before.withAction);
    expect(after.contacted).toBe(before.contacted);
  });

  it('une tentative sans contact compte dans A, pas dans C', async () => {
    const before = await coverage(dg);
    const [none] = await debtors(sup01, 'coverage=WITHOUT_ACTION');
    await recoveryVisit(none!.clientId, { contactEffective: false });
    const after = await coverage(dg);
    expect(after.withAction).toBe(before.withAction + 1);
    expect(after.contacted).toBe(before.contacted);
    expect(after.withoutAction).toBe(before.withoutAction - 1);
  });

  it('un contact effectif chez un débiteur tenté seulement augmente C, pas A', async () => {
    const before = await coverage(dg);
    const [attempt] = await debtors(sup01, 'coverage=ATTEMPT_ONLY');
    await recoveryVisit(attempt!.clientId, { contactEffective: true, promiseMade: false });
    const after = await coverage(dg);
    expect(after.withAction).toBe(before.withAction);
    expect(after.contacted).toBe(before.contacted + 1);
  });
});

describe('T08 : promesse de paiement, jamais un paiement (F-019, D-002)', () => {
  let promiseId: string;
  let missionId: string;
  const promisedDate = doualaDayKey(new Date(Date.now() + 10 * 86_400_000));

  beforeAll(async () => {
    const [d] = await debtors(sup01, 'coverage=CONTACTED');
    missionId = await recoveryVisit(d!.clientId, {
      contactEffective: true,
      promiseMade: true,
      promiseAmount: '75000',
      promiseDate: promisedDate,
    });
    const p = await ctx.prisma.paymentPromise.findUniqueOrThrow({
      where: { sourceMissionId: missionId },
    });
    promiseId = p.id;
  });

  it('crée la promesse à la soumission, au statut « enregistrée », sans aucun paiement', async () => {
    const res = await get(ctx.app, rec01, `/api/v1/recovery/promises/${promiseId}`);
    expect(res.statusCode, res.body).toBe(200);
    const p = res.json();
    expect(p.status).toBe('RECORDED');
    expect(p.declaredAmount).toBe('75000.00');
    expect(p.promisedDate).toBe(promisedDate);
    expect(p.verifiedPaymentAmount).toBeNull();
    expect(p.allowedActions).not.toContain('verify');
    // Une seule promesse par mission.
    expect(
      (
        await send(rec01, '/api/v1/recovery/promises', {
          missionId,
          declaredAmount: '10000',
          promisedDate,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'PROMISE_RECORDED', entityId: promiseId },
      }),
    ).toBe(1);
  });

  it('une promesse échue sans vérification reste « À VÉRIFIER »', async () => {
    const old = await ctx.prisma.paymentPromise.findFirstOrThrow({
      where: { verificationOutcome: null, promisedDate: { lt: new Date(Date.now() - 86_400_000) } },
    });
    const list = await get(
      ctx.app,
      dg,
      '/api/v1/recovery/promises?status=PENDING_VERIFICATION&pageSize=100',
    );
    expect(list.json().items.map((i: { id: string }) => i.id)).toContain(old.id);
    expect(
      list.json().items.every((i: { status: string }) => i.status === 'PENDING_VERIFICATION'),
    ).toBe(true);
  });

  it('seul un tiers habilité vérifie, avec une source et un montant cohérent', async () => {
    const url = `/api/v1/recovery/promises/${promiseId}/verify`;
    const body = {
      outcome: 'HONORED',
      verifiedPaymentAmount: '75000',
      verifiedAt: doualaDayKey(new Date()),
      verificationSource: 'Relevé fictif RLV-TEST-001',
    };
    // L'agent qui a recueilli la promesse ne la vérifie pas.
    expect((await send(rec01, url, body)).statusCode).toBe(403);
    // Un superviseur n'a pas la permission de vérifier une promesse (D-002).
    expect((await send(sup01, url, body)).statusCode).toBe(403);
    expect((await send(ctl01, url, { ...body, verificationSource: '' })).statusCode).toBe(400);
    expect((await send(ctl01, url, { ...body, verifiedPaymentAmount: '50000' })).statusCode).toBe(
      422,
    );
    const ok = await send(ctl01, url, body);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({
      status: 'HONORED',
      verifiedPaymentAmount: '75000.00',
      verificationSource: 'Relevé fictif RLV-TEST-001',
    });
    expect((await send(ctl01, url, body)).statusCode).toBe(409);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'PROMISE_VERIFIED', entityId: promiseId },
      }),
    ).toBe(1);
  });

  it('protège la promesse en base et refuse l’accès hors périmètre', async () => {
    await expect(
      ctx.prisma.paymentPromise.update({
        where: { id: promiseId },
        data: { declaredAmount: '1' },
      }),
    ).rejects.toThrow(/CECAW360_PROMISE_KEPT/);
    await expect(ctx.prisma.paymentPromise.delete({ where: { id: promiseId } })).rejects.toThrow(
      /CECAW360_PROMISE_KEPT/,
    );
    expect((await get(ctx.app, sup02, `/api/v1/recovery/promises/${promiseId}`)).statusCode).toBe(
      404,
    );
  });

  it('l’alerte « promesses proches de l’échéance » est calculée', async () => {
    const alerts = (await get(ctx.app, dg, '/api/v1/alerts')).json();
    const a = alerts.items.find((i: { code: string }) => i.code === 'PROMISES_DUE_SOON');
    expect(typeof a.count).toBe('number');
  });
});
