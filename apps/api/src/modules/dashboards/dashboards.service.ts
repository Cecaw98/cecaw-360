// Tableaux de bord (§4.30–4.31, F-022). Composés des KPI (même calcul, même périmètre) et de
// compteurs calculés à la lecture. Chaque tuile précise si elle compte « sur la période » ou
// « à ce jour », et renvoie vers la liste détaillée (permissions revérifiées par les listes).
import { Prisma, type PrismaClient } from '@cecaw/database';
import {
  type AgenciesDashboard,
  type DashboardTile,
  type KpiCode,
  type KpiQuery,
  type KpiResult,
  DEMO_SUPERVISION_OBJECTIVE_REFERENCES,
  LATE_ELIGIBLE,
  type OverviewResponse,
  PROMISE_STATUSES,
  type PromiseStatus,
  type RecoveryDashboard,
  doualaDayKey,
  promiseStatus,
} from '@cecaw/shared';
import { thresholdValue } from '../../lib/thresholds.js';
import type { AuthUser } from '../../types.js';
import type { RecoveryService } from '../recovery/recovery.service.js';
import type { KpisService, Scope } from './kpis.service.js';

const SOURCE =
  'Base CECAW 360 (missions, rapports, actions, contre-vérifications) et imports fictifs';
const n = (v: unknown) => Number(v ?? 0);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export class DashboardsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly kpis: KpisService,
    private readonly recovery: Pick<RecoveryService, 'coverageFor' | 'breakdown'>,
  ) {}

  async supervisionObjectives(user: AuthUser, month: string) {
    const { agencyIds } = await this.kpis.scopeOf(user, { codes: [] });
    // Une journée peut comprendre plusieurs rapports pour plusieurs commerciales.
    return this.prisma.$queryRaw<
      { id: string; name: string; monthly: number; annual: number; scheduledDays: number }[]
    >`
      WITH days AS (
        SELECT DISTINCT r."authorId", (r."startedAtDevice" AT TIME ZONE 'Africa/Douala')::date AS day
        FROM "Report" r JOIN "Mission" m ON m.id=r."missionId"
        JOIN "MissionType" t ON t.id=m."missionTypeId"
        WHERE t.code='MOBILE_SAVINGS_SUPERVISION' AND r.status='SUBMITTED'
          AND m."agencyId" = ANY(${agencyIds}::uuid[])
          AND r."startedAtDevice" >= (${month.slice(0, 4) + '-01-01'}::date::timestamp AT TIME ZONE 'Africa/Douala')
          AND r."startedAtDevice" < ((${month.slice(0, 4) + '-01-01'}::date + interval '1 year') AT TIME ZONE 'Africa/Douala')
      )
      SELECT u.id, concat_ws(' ', u."firstName",u."lastName") AS name,
        count(d.day) FILTER (WHERE to_char(d.day,'YYYY-MM')=${month})::int AS monthly,
        count(d.day)::int AS annual,
        count(d.day) FILTER (WHERE to_char(d.day,'YYYY-MM')=${month}
          AND extract(isodow from d.day) = ANY(${[...DEMO_SUPERVISION_OBJECTIVE_REFERENCES.isoWeekdays]}::int[]))::int AS "scheduledDays"
      FROM "User" u JOIN "UserRole" ur ON ur."userId"=u.id JOIN "Role" role ON role.id=ur."roleId"
      LEFT JOIN days d ON d."authorId"=u.id
      WHERE role.code='SUPERVISEUR' AND (d.day IS NOT NULL OR (u.active AND u."agencyId"=ANY(${agencyIds}::uuid[])))
      GROUP BY u.id ORDER BY name,u.id`;
  }

  private header(s: Scope) {
    return {
      period: { from: s.from.toISOString(), to: s.to.toISOString() },
      agencyIds: s.agencyIds,
      refreshedAt: new Date().toISOString(),
      source: SOURCE,
    };
  }

  private kpiQuery(q: KpiQuery, codes: KpiCode[], extra: Partial<KpiQuery> = {}): KpiQuery {
    return { ...q, ...extra, codes };
  }

  // ------------------------------------------------------------------ Direction (§4.30)

  async overview(user: AuthUser, q: KpiQuery): Promise<OverviewResponse> {
    const s = await this.kpis.scopeOf(user, q);
    const kpis = await this.kpis.compute(
      user,
      this.kpiQuery(q, ['K01', 'K02', 'K03', 'K04', 'K05', 'K06', 'K07', 'K10']),
    );
    const k = new Map(kpis.map((x) => [x.code, x]));
    const mf = this.kpis.missionFilter(s);
    const authorF = this.kpis.missionFilter(s, 'm', Prisma.raw('rp."authorId"'));

    const [m] = await this.prisma.$queryRaw<{ done: bigint; late: bigint }[]>`
      SELECT
        count(*) FILTER (WHERE m.status IN ('REPORT_SUBMITTED', 'CLOSED')
          AND m."completedAt" >= ${s.from} AND m."completedAt" < ${s.to}) AS done,
        count(*) FILTER (WHERE m.status::text = ANY(${[...LATE_ELIGIBLE]}::text[])
          AND m."scheduledEndAt" < ${s.now}) AS late
      FROM "Mission" m JOIN "MissionType" t ON t.id = m."missionTypeId"
      WHERE ${mf}`;
    const [r] = await this.prisma.$queryRaw<{ transmitted: bigint; review: bigint }[]>`
      SELECT count(*) AS transmitted,
             count(*) FILTER (WHERE rp."verificationStatus" = 'REQUIRES_REVIEW'
               OR (rp."verificationStatus" = 'NOT_REVIEWED'
                   AND rp."gpsCoherenceStatus" IN ('OFF_SITE_REVIEW', 'REQUIRES_REVIEW'))) AS review
      FROM "Report" rp
      JOIN "Mission" m ON m.id = rp."missionId"
      JOIN "MissionType" t ON t.id = m."missionTypeId"
      WHERE ${authorF} AND rp.status = 'SUBMITTED'
        AND rp."submittedAtServer" >= ${s.from} AND rp."submittedAtServer" < ${s.to}`;
    const [a] = await this.prisma.$queryRaw<{ open: bigint; overdue: bigint }[]>`
      SELECT count(*) AS open, count(*) FILTER (WHERE a."dueAt" < ${s.now}) AS overdue
      FROM "FollowUpAction" a
      WHERE a."agencyId" = ANY(${s.agencyIds}::uuid[]) AND a.status IN ('OPEN', 'IN_PROGRESS')
        ${s.agentId ? Prisma.sql`AND a."assignedToId" = ${s.agentId}::uuid` : Prisma.empty}`;
    const [cv] = await this.prisma.$queryRaw<{ done: bigint; todo: bigint }[]>`
      SELECT
        count(*) FILTER (WHERE cv.status = 'SUBMITTED'
          AND cv."submittedAt" >= ${s.from} AND cv."submittedAt" < ${s.to}) AS done,
        count(*) FILTER (WHERE cv.status = 'DRAFT' AND vm.status <> 'CANCELLED') AS todo
      FROM "CounterVerification" cv
      JOIN "Mission" om ON om.id = cv."originalMissionId"
      LEFT JOIN "Mission" vm ON vm.id = cv."verificationMissionId"
      WHERE om."agencyId" = ANY(${s.agencyIds}::uuid[])`;

    const tile = (
      code: string,
      label: string,
      value: number | null,
      basis: DashboardTile['basis'],
      detailPath: string | null,
      from?: KpiResult,
    ): DashboardTile => ({
      code,
      label,
      value: from ? (from.status === 'OK' ? from.value : null) : value,
      unit: from && from.unit === 'PERCENT' ? 'PERCENT' : 'COUNT',
      status: from ? from.status : 'OK',
      basis,
      detailPath,
    });
    const periodQuery = `from=${encodeURIComponent(s.from.toISOString())}&to=${encodeURIComponent(s.to.toISOString())}`;
    const tiles: DashboardTile[] = [
      tile(
        'MISSIONS_PLANNED',
        'Missions planifiées',
        k.get('K01')!.denominator,
        'PERIOD',
        `/missions?${periodQuery}`,
      ),
      tile(
        'MISSIONS_DONE',
        'Missions réalisées',
        n(m?.done),
        'PERIOD',
        `/missions?status=CLOSED&${periodQuery}`,
      ),
      tile('MISSIONS_LATE', 'Missions en retard', n(m?.late), 'CURRENT', '/missions?late=true'),
      tile('REPORTS_TRANSMITTED', 'Rapports transmis', n(r?.transmitted), 'PERIOD', '/reports'),
      tile(
        'REPORTS_LATE',
        'Rapports tardifs',
        k.get('K10')!.numerator,
        'PERIOD',
        '/reports?coherence=LATE_REPORT',
      ),
      tile(
        'REPORTS_TO_REVIEW',
        'Rapports nécessitant une vérification',
        n(r?.review),
        'PERIOD',
        '/reports?review=REQUIRES_REVIEW',
      ),
      tile('ACTIONS_OPEN', 'Actions ouvertes', n(a?.open), 'CURRENT', '/actions?status=OPEN'),
      tile(
        'ACTIONS_OVERDUE',
        'Actions échues',
        n(a?.overdue),
        'CURRENT',
        '/actions?status=OVERDUE',
      ),
      tile(
        'COUNTER_VISITS_DONE',
        'Contre-visites réalisées',
        n(cv?.done),
        'PERIOD',
        '/verifications?status=SUBMITTED',
      ),
      tile(
        'COUNTER_VISITS_TO_DO',
        'Contre-visites à réaliser',
        n(cv?.todo),
        'CURRENT',
        '/verifications?status=DRAFT',
      ),
      tile(
        'COVERAGE_RATE',
        'Taux de couverture des débiteurs',
        null,
        'PERIOD',
        '/dashboard/recovery',
        k.get('K06'),
      ),
    ];

    // Évolution de l'activité : par jour (Douala) sur la période.
    const rows = await this.prisma.$queryRaw<
      { day: Date; planned: bigint; done: bigint; reports: bigint }[]
    >`
      WITH days AS (
        SELECT generate_series(
          (${s.from}::timestamptz AT TIME ZONE 'Africa/Douala')::date,
          ((${s.to}::timestamptz - interval '1 second') AT TIME ZONE 'Africa/Douala')::date,
          interval '1 day')::date AS day
      ),
      ms AS (
        SELECT m."scheduledStartAt", m."completedAt", m.status
        FROM "Mission" m JOIN "MissionType" t ON t.id = m."missionTypeId"
        WHERE ${mf} AND m.status NOT IN ('DRAFT', 'CANCELLED')
      ),
      rs AS (
        SELECT rp."submittedAtServer" FROM "Report" rp
        JOIN "Mission" m ON m.id = rp."missionId"
        JOIN "MissionType" t ON t.id = m."missionTypeId"
        WHERE ${authorF} AND rp.status = 'SUBMITTED'
          AND rp."submittedAtServer" >= ${s.from} AND rp."submittedAtServer" < ${s.to}
      )
      SELECT d.day,
        (SELECT count(*) FROM ms WHERE (ms."scheduledStartAt" AT TIME ZONE 'Africa/Douala')::date = d.day) AS planned,
        (SELECT count(*) FROM ms WHERE ms.status IN ('REPORT_SUBMITTED', 'CLOSED')
           AND (ms."completedAt" AT TIME ZONE 'Africa/Douala')::date = d.day) AS done,
        (SELECT count(*) FROM rs WHERE (rs."submittedAtServer" AT TIME ZONE 'Africa/Douala')::date = d.day) AS reports
      FROM days d ORDER BY d.day`;

    return {
      ...this.header(s),
      tiles,
      kpis,
      activity: rows.map((x) => ({
        day: dayOf(x.day),
        planned: n(x.planned),
        done: n(x.done),
        reports: n(x.reports),
      })),
    };
  }

  // ------------------------------------------------------------------ comparatif des agences

  async agencies(
    user: AuthUser,
    q: KpiQuery,
    codes: KpiCode[] = ['K01', 'K02', 'K03', 'K05', 'K06', 'K07', 'K10'],
  ): Promise<AgenciesDashboard> {
    const s = await this.kpis.scopeOf(user, q);
    const agencies = await this.prisma.agency.findMany({
      where: { id: { in: s.agencyIds } },
      select: { id: true, name: true, region: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    const rows: AgenciesDashboard['rows'] = [];
    for (const a of agencies) {
      rows.push({
        agency: { id: a.id, name: a.name, regionName: a.region.name },
        kpis: await this.kpis.compute(
          user,
          this.kpiQuery(q, codes, {
            agencyId: a.id,
            regionId: undefined,
          }),
        ),
      });
    }
    return { ...this.header(s), rows };
  }

  // ------------------------------------------------------------------ Recouvrement (§4.31)

  async recoveryDashboard(user: AuthUser, q: KpiQuery): Promise<RecoveryDashboard> {
    const s = await this.kpis.scopeOf(user, q);
    const p = {
      from: s.from.toISOString(),
      to: s.to.toISOString(),
      ...(s.snapshotDate ? { snapshotDate: s.snapshotDate } : {}),
    };
    const kpis = await this.kpis.compute(user, this.kpiQuery(q, ['K06', 'K07', 'K08', 'K09']));
    const agencies = await this.prisma.agency.findMany({
      where: { id: { in: s.agencyIds } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    const byAgency: RecoveryDashboard['byAgency'] = [];
    for (const a of agencies) {
      const { coverage } = await this.recovery.coverageFor([a.id], p);
      byAgency.push({
        agency: a,
        state: coverage.state,
        population: coverage.population,
        withAction: coverage.withAction,
        contacted: coverage.contacted,
        withoutAction: coverage.withoutAction,
        coverageRate: coverage.coverageRate.value,
        contactRate: coverage.contactRate.value,
      });
    }
    const breakdown = await this.recovery.breakdown(s.agencyIds, p);

    // Promesses : enregistrées dans la période ; statuts déduits des dates (D-002).
    const dueSoon = await thresholdValue(this.prisma, 'PROMISE_DUE_SOON_DAYS');
    const today = doualaDayKey(s.now);
    const promises = await this.prisma.paymentPromise.findMany({
      where: {
        agencyId: { in: s.agencyIds },
        ...(s.agentId ? { recordedById: s.agentId } : {}),
        OR: [
          { createdAt: { gte: s.from, lt: s.to } },
          { verificationOutcome: null, promisedDate: { lt: new Date(`${today}T00:00:00Z`) } },
        ],
      },
      select: { createdAt: true, promisedDate: true, verificationOutcome: true },
    });
    const byStatus = Object.fromEntries(PROMISE_STATUSES.map((st) => [st, 0])) as Record<
      PromiseStatus,
      number
    >;
    let recordedInPeriod = 0;
    let pendingVerification = 0;
    for (const pr of promises) {
      const st = promiseStatus(
        { promisedDate: dayOf(pr.promisedDate), verificationOutcome: pr.verificationOutcome },
        today,
        dueSoon,
      );
      if (st === 'PENDING_VERIFICATION') pendingVerification += 1;
      if (pr.createdAt >= s.from && pr.createdAt < s.to) {
        recordedInPeriod += 1;
        byStatus[st] += 1;
      }
    }
    return {
      ...this.header(s),
      snapshotDate: breakdown.snapshotDate,
      kpis,
      promises: { recordedInPeriod, byStatus, pendingVerification },
      byAgency,
      byAgent: breakdown.byAgent,
      trend: breakdown.trend,
    };
  }
}
