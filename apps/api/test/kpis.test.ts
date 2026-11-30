// Indicateurs K01 à K10 (§4.27–4.29, D-002, D-005, D-019, D-020) : valeurs recalculées ici
// indépendamment (lecture Prisma + calcul JavaScript), états de la règle 8, périmètre d'agence.
import { THRESHOLDS, coveragePeriod, doualaDayKey } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let sup06: Session;
let agt001: Session;
let ag01: string;
let ag02: string;
const period = coveragePeriod(doualaDayKey(new Date()));
const from = new Date(period.from);
const to = new Date(period.to);

interface Kpi {
  code: string;
  status: string;
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  snapshotDate: string | null;
  explanation: string | null;
  parameters: { code: string; value: number; provisional: boolean }[];
  scope: { agencyIds: string[] };
}

async function kpis(session: Session, query = ''): Promise<Map<string, Kpi>> {
  const res = await get(ctx.app, session, `/api/v1/dashboard/kpis${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return new Map(res.json().items.map((k: Kpi) => [k.code, k]));
}

const pct = (num: number, den: number) => Math.round((num / den) * 1000) / 10;

beforeAll(async () => {
  ctx = await setupTestApp({ fresh: true });
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
  sup06 = await login(ctx.app, 'SUP-06');
  agt001 = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));

describe('Couverture des débiteurs K06–K08 (jeu pédagogique)', () => {
  it('K06 = 62,5 %, K07 = 40 %, K08 = 45, recalculés depuis la base', async () => {
    const k = await kpis(dg, '?codes=K06&codes=K07&codes=K08');
    expect(k.get('K06')).toMatchObject({
      status: 'OK',
      value: 62.5,
      numerator: 75,
      denominator: 120,
    });
    expect(k.get('K07')).toMatchObject({
      status: 'OK',
      value: 40,
      numerator: 48,
      denominator: 120,
    });
    expect(k.get('K08')).toMatchObject({ status: 'OK', value: 45, denominator: 120 });
    expect(k.get('K06')!.snapshotDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('agence sans snapshot : DONNÉES NON DISPONIBLES, jamais 0', async () => {
    const k = await kpis(sup06, '?codes=K06&codes=K08');
    expect(k.get('K06')).toMatchObject({ status: 'DONNEES_NON_DISPONIBLES', value: null });
    expect(k.get('K08')).toMatchObject({ status: 'DONNEES_NON_DISPONIBLES', value: null });
  });
});

describe('Indicateurs d’activité, recalculés indépendamment', () => {
  it('K01 : missions clôturées / missions prévues (hors brouillons et annulées)', async () => {
    const missions = await ctx.prisma.mission.findMany({
      where: { scheduledStartAt: { gte: from, lt: to } },
      select: { status: true },
    });
    const eligible = missions.filter((m) => m.status !== 'DRAFT' && m.status !== 'CANCELLED');
    const closed = eligible.filter((m) => m.status === 'CLOSED').length;
    const k = (await kpis(dg, '?codes=K01')).get('K01')!;
    expect(k).toMatchObject({ status: 'OK', numerator: closed, denominator: eligible.length });
    expect(k.value).toBe(pct(closed, eligible.length));
  });

  it('K04 : missions réalisées hors contrôle ayant une contre-vérification soumise', async () => {
    const missions = await ctx.prisma.mission.findMany({
      where: {
        status: { in: ['REPORT_SUBMITTED', 'CLOSED'] },
        completedAt: { gte: from, lt: to },
        missionType: { domain: { not: 'CONTROL' } },
      },
      select: { verificationsAsOrigin: { where: { status: 'SUBMITTED' }, select: { id: true } } },
    });
    const num = missions.filter((m) => m.verificationsAsOrigin.length > 0).length;
    const k = (await kpis(dg, '?codes=K04')).get('K04')!;
    expect(k).toMatchObject({ numerator: num, denominator: missions.length });
  });

  it('K05 : actions terminées au plus tard à leur échéance, échue dans la période', async () => {
    const now = new Date();
    const actions = await ctx.prisma.followUpAction.findMany({
      where: { dueAt: { gte: from, lt: to < now ? to : now } },
      select: { completedAt: true, dueAt: true },
    });
    const onTime = actions.filter((a) => a.completedAt && a.completedAt <= a.dueAt).length;
    const k = (await kpis(dg, '?codes=K05')).get('K05')!;
    expect(k).toMatchObject({ numerator: onTime, denominator: actions.length });
  });

  it('K10 : saisie au-delà du seuil provisoire après la fin de visite', async () => {
    const max = THRESHOLDS.MAX_REPORT_DELAY_MINUTES.defaultValue;
    const reports = await ctx.prisma.report.findMany({
      where: {
        status: 'SUBMITTED',
        submittedAtServer: { gte: from, lt: to },
        recordedAtDevice: { not: null },
        visit: { checkOutAtDevice: { not: null } },
      },
      select: { recordedAtDevice: true, visit: { select: { checkOutAtDevice: true } } },
    });
    const late = reports.filter(
      (r) => r.recordedAtDevice!.getTime() > r.visit!.checkOutAtDevice!.getTime() + max * 60_000,
    ).length;
    const k = (await kpis(dg, '?codes=K10')).get('K10')!;
    expect(k).toMatchObject({ numerator: late, denominator: reports.length });
    expect(k.parameters).toEqual([
      { code: 'MAX_REPORT_DELAY_MINUTES', value: max, provisional: true },
    ]);
    expect(k.explanation).toMatch(/provisoire/);
  });

  it('K02 et K03 sont calculés avec leurs paramètres provisoires', async () => {
    const k = await kpis(dg, '?codes=K02&codes=K03');
    for (const code of ['K02', 'K03']) {
      const r = k.get(code)!;
      expect(r.status).toBe('OK');
      expect(r.numerator!).toBeLessThanOrEqual(r.denominator!);
      expect(r.parameters.every((p) => p.provisional)).toBe(true);
    }
  });
});

describe('K09 : promesses non honorées, sans jamais déduire un non-paiement', () => {
  it('ne compte que les promesses échues vérifiées (ni « À VÉRIFIER », ni contestées)', async () => {
    const today = new Date(`${doualaDayKey(new Date())}T00:00:00Z`);
    const promises = await ctx.prisma.paymentPromise.findMany({
      // Dates promises = jours calendaires de Douala (bornes en jours, pas en instants).
      where: {
        promisedDate: { gte: new Date(`${doualaDayKey(from)}T00:00:00Z`), lt: today },
      },
      select: { verificationOutcome: true },
    });
    const den = promises.filter(
      (p) => p.verificationOutcome && p.verificationOutcome !== 'DISPUTED',
    ).length;
    const num = promises.filter((p) => p.verificationOutcome === 'NOT_HONORED').length;
    const k = (await kpis(dg, '?codes=K09')).get('K09')!;
    if (den === 0) expect(k).toMatchObject({ status: 'DONNEES_NON_DISPONIBLES', value: null });
    else expect(k).toMatchObject({ status: 'OK', numerator: num, denominator: den });
  });

  it('aucune promesse vérifiable : DONNÉES NON DISPONIBLES (D-002)', async () => {
    const k = (await kpis(dg, '?codes=K09&from=2020-01-01T00:00:00Z&to=2020-02-01T00:00:00Z')).get(
      'K09',
    )!;
    expect(k).toMatchObject({ status: 'DONNEES_NON_DISPONIBLES', value: null, numerator: null });
  });
});

describe('Règle 8 et périmètre d’agence', () => {
  it('dénominateur nul : NON CALCULABLE, jamais 0 %', async () => {
    const k = await kpis(
      dg,
      '?codes=K01&codes=K05&codes=K10&from=2020-01-01T00:00:00Z&to=2020-02-01T00:00:00Z',
    );
    for (const code of ['K01', 'K05', 'K10'])
      expect(k.get(code)).toMatchObject({ status: 'NON_CALCULABLE', value: null, denominator: 0 });
  });

  it('un superviseur ne voit que son agence ; une autre agence est refusée', async () => {
    const own = (await kpis(sup01, '?codes=K01')).get('K01')!;
    expect(own.scope.agencyIds).toEqual([ag01]);
    const expected = await ctx.prisma.mission.count({
      where: {
        agencyId: ag01,
        scheduledStartAt: { gte: from, lt: to },
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      },
    });
    expect(own.denominator).toBe(expected);
    const all = (await kpis(dg, '?codes=K01')).get('K01')!;
    expect(all.denominator!).toBeGreaterThan(own.denominator!);
    expect(
      (await get(ctx.app, sup01, `/api/v1/dashboard/kpis?codes=K01&agencyId=${ag02}`)).statusCode,
    ).toBe(403);
    expect((await get(ctx.app, agt001, '/api/v1/dashboard/kpis')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/dashboard/kpis')).statusCode).toBe(401);
  });

  it('la couverture d’une agence ne contient que ses débiteurs', async () => {
    const latest = (await kpis(dg, '?codes=K06')).get('K06')!.snapshotDate!;
    const rows = await ctx.prisma.debtorSnapshot.findMany({
      where: { snapshotDate: new Date(`${latest}T00:00:00Z`), agencyId: ag01 },
      distinct: ['clientId'],
      select: { clientId: true },
    });
    expect((await kpis(sup01, '?codes=K06')).get('K06')!.denominator).toBe(rows.length);
  });

  it('les filtres agent et domaine restreignent le calcul', async () => {
    const agent = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'REC-01' } });
    const k = (await kpis(dg, `?codes=K01&agentId=${agent.id}&domain=RECOVERY`)).get('K01')!;
    const expected = await ctx.prisma.mission.count({
      where: {
        assignedToId: agent.id,
        missionType: { domain: 'RECOVERY' },
        scheduledStartAt: { gte: from, lt: to },
        status: { notIn: ['DRAFT', 'CANCELLED'] },
      },
    });
    expect(k.denominator).toBe(expected);
  });
});
