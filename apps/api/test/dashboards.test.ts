// Tableaux de bord Direction, agences et Recouvrement (§4.30–4.31, F-022) : cohérence avec les
// KPI, sommes par agence égales au total et périmètre d'agence.
import { createHash, randomUUID } from 'node:crypto';
import { canonicalJson } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let agt001: Session;
let ag01: string;

async function body(session: Session, url: string) {
  const res = await get(ctx.app, session, url);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}

async function addSavingsReport(
  authorId: string,
  agencyId: string,
  startedAtDevice: Date,
  status: 'DRAFT' | 'SUBMITTED' = 'SUBMITTED',
) {
  const [type, target] = await Promise.all([
    ctx.prisma.missionType.findUniqueOrThrow({
      where: { code: 'MOBILE_SAVINGS_SUPERVISION' },
      include: { formTemplate: true },
    }),
    ctx.prisma.clientReference.findFirstOrThrow({ where: { agencyId } }),
  ]);
  if (!type.formTemplate) throw new Error('Formulaire Épargne mobile absent du seed de test.');
  const mission = await ctx.prisma.mission.create({
    data: {
      reference: `OBJ-${randomUUID()}`,
      title: 'Sortie Épargne mobile de test',
      agencyId,
      missionTypeId: type.id,
      targetType: 'CLIENT',
      targetId: target.id,
      assignedToId: authorId,
      status: 'REPORT_SUBMITTED',
    },
  });
  const payloadJson = { observations: 'Sortie de test' };
  const reportHash = createHash('sha256').update(canonicalJson(payloadJson)).digest('hex');
  await ctx.prisma.report.create({
    data: {
      missionId: mission.id,
      authorId,
      formTemplateId: type.formTemplate.id,
      formVersion: type.formTemplate.version,
      status,
      startedAtDevice,
      payloadJson,
      ...(status === 'SUBMITTED'
        ? {
            submittedAtServer: new Date(startedAtDevice.getTime() + 60 * 60 * 1000),
            immutableHash: reportHash,
            versions: {
              create: {
                versionNumber: 1,
                payloadJson,
                hash: reportHash,
                kind: 'INITIAL',
                createdById: authorId,
              },
            },
          }
        : {}),
    },
  });
}

beforeAll(async () => {
  ctx = await setupTestApp({ fresh: true });
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));

describe('Tableau de bord Direction (§4.30)', () => {
  it('présente les rubriques minimales, cohérentes avec les KPI', async () => {
    const o = await body(dg, '/api/v1/dashboard/overview');
    const tile = (code: string) => o.tiles.find((t: { code: string }) => t.code === code);
    for (const code of [
      'MISSIONS_PLANNED',
      'MISSIONS_DONE',
      'MISSIONS_LATE',
      'REPORTS_TRANSMITTED',
      'REPORTS_LATE',
      'REPORTS_TO_REVIEW',
      'ACTIONS_OPEN',
      'ACTIONS_OVERDUE',
      'COUNTER_VISITS_DONE',
      'COUNTER_VISITS_TO_DO',
      'COVERAGE_RATE',
    ])
      expect(tile(code), code).toBeDefined();
    const kpi = (code: string) => o.kpis.find((k: { code: string }) => k.code === code);
    expect(tile('MISSIONS_PLANNED').value).toBe(kpi('K01').denominator);
    expect(tile('REPORTS_LATE').value).toBe(kpi('K10').numerator);
    expect(tile('COVERAGE_RATE')).toMatchObject({ unit: 'PERCENT', value: 62.5, status: 'OK' });
    expect(tile('ACTIONS_OPEN').basis).toBe('CURRENT');
    // Évolution : un point par jour de la période, sommes égales aux tuiles.
    expect(o.activity).toHaveLength(30);
    const sum = (k: 'planned' | 'reports') =>
      o.activity.reduce((s: number, d: Record<string, number>) => s + d[k]!, 0);
    expect(sum('planned')).toBe(tile('MISSIONS_PLANNED').value);
    expect(sum('reports')).toBe(tile('REPORTS_TRANSMITTED').value);
  });

  it('se restreint au périmètre de l’utilisateur', async () => {
    const own = await body(sup01, '/api/v1/dashboard/overview');
    expect(own.agencyIds).toEqual([ag01]);
    const all = await body(dg, '/api/v1/dashboard/overview');
    const planned = (o: { tiles: { code: string; value: number }[] }) =>
      o.tiles.find((t) => t.code === 'MISSIONS_PLANNED')!.value;
    expect(planned(own)).toBeLessThan(planned(all));
    expect((await get(ctx.app, agt001, '/api/v1/dashboard/overview')).statusCode).toBe(403);
  });
});

describe('Comparatif des agences', () => {
  it('la somme des agences redonne le total du périmètre', async () => {
    const a = await body(dg, '/api/v1/dashboard/agencies');
    expect(a.rows).toHaveLength(6);
    const den = (kpis: { code: string; denominator: number | null }[]) =>
      kpis.find((k) => k.code === 'K01')!.denominator ?? 0;
    const total = (await body(dg, '/api/v1/dashboard/kpis?codes=K01')).items[0].denominator;
    expect(a.rows.reduce((s: number, r: { kpis: never[] }) => s + den(r.kpis), 0)).toBe(total);
    const sup = await body(sup01, '/api/v1/dashboard/agencies');
    expect(sup.rows.map((r: { agency: { id: string } }) => r.agency.id)).toEqual([ag01]);
  });
});

describe('Tableau de bord Recouvrement (§4.31)', () => {
  it('total, répartition par agence et par agent, promesses et tendance', async () => {
    const r = await body(dg, '/api/v1/dashboard/recovery');
    const kpi = (code: string) => r.kpis.find((k: { code: string }) => k.code === code);
    expect(kpi('K06')).toMatchObject({ numerator: 75, denominator: 120, value: 62.5 });
    expect(kpi('K07')).toMatchObject({ numerator: 48, value: 40 });
    expect(kpi('K08')).toMatchObject({ value: 45 });
    // Répartition par agence : sommes = total ; agence sans snapshot sans valeur de remplacement.
    const withData = r.byAgency.filter((a: { state: string }) => a.state === 'OK');
    expect(withData.reduce((s: number, a: { population: number }) => s + a.population, 0)).toBe(
      120,
    );
    expect(withData.reduce((s: number, a: { withAction: number }) => s + a.withAction, 0)).toBe(75);
    const missing = r.byAgency.find(
      (a: { state: string }) => a.state === 'DONNEES_NON_DISPONIBLES',
    );
    expect(missing).toMatchObject({ population: null, coverageRate: null });
    // Par agent : chaque ligne ≤ total ; un débiteur peut compter pour plusieurs agents.
    expect(r.byAgent.length).toBeGreaterThan(0);
    for (const a of r.byAgent) expect(a.debtorsWithAction).toBeLessThanOrEqual(75);
    expect(r.trend.length).toBeGreaterThanOrEqual(4);
    expect(r.promises.pendingVerification).toBeGreaterThanOrEqual(0);
    expect(r.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('un superviseur ne voit que les débiteurs de son agence', async () => {
    const r = await body(sup01, '/api/v1/dashboard/recovery');
    expect(r.byAgency).toHaveLength(1);
    expect(r.byAgency[0].agency.id).toBe(ag01);
    expect(r.kpis.find((k: { code: string }) => k.code === 'K06').denominator).toBe(
      r.byAgency[0].population,
    );
  });
});
it('présente les superviseurs sans sortie et protège les objectifs par agence', async () => {
  const path = '/api/v1/dashboard/supervision-objectives?month=1999-01';
  const rows = await body(sup01, path);
  const expected = await ctx.prisma.user.findMany({
    where: { active: true, agencyId: ag01, roles: { some: { role: { code: 'SUPERVISEUR' } } } },
    select: { id: true },
  });
  expect(rows.map((r: { id: string }) => r.id).sort()).toEqual(expected.map((r) => r.id).sort());
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row).toMatchObject({ monthly: 0, annual: 0, scheduledDays: 0 });
  expect((await get(ctx.app, agt001, path)).statusCode).toBe(403);
});

it('compte les journées locales distinctes avec rapport soumis et limite les données à l’agence', async () => {
  const supervisor = await ctx.prisma.user.findUniqueOrThrow({
    where: { employeeCode: 'SUP-01' },
  });
  const otherSupervisor = await ctx.prisma.user.findUniqueOrThrow({
    where: { employeeCode: 'SUP-02' },
  });
  const otherAgency = await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } });

  await addSavingsReport(supervisor.id, ag01, new Date('2023-12-31T23:30:00Z'));
  await addSavingsReport(supervisor.id, ag01, new Date('2024-01-01T23:30:00Z'));
  await addSavingsReport(supervisor.id, ag01, new Date('2024-01-02T12:00:00Z'));
  await addSavingsReport(supervisor.id, ag01, new Date('2024-01-04T12:00:00Z'));
  await addSavingsReport(supervisor.id, ag01, new Date('2024-02-05T12:00:00Z'));
  await addSavingsReport(supervisor.id, ag01, new Date('2024-01-03T12:00:00Z'), 'DRAFT');
  await addSavingsReport(otherSupervisor.id, otherAgency.id, new Date('2024-01-02T12:00:00Z'));

  const rows = await body(sup01, '/api/v1/dashboard/supervision-objectives?month=2024-01');
  const own = rows.find((row: { id: string }) => row.id === supervisor.id);
  expect(own).toMatchObject({ monthly: 3, annual: 4, scheduledDays: 2 });
  expect(rows.some((row: { id: string }) => row.id === otherSupervisor.id)).toBe(false);
});
