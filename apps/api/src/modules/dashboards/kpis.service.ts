// Calcul des indicateurs K01 à K10 (§4.27–4.29, D-002, D-005, D-019, D-020) depuis la base.
// - Périmètre OBLIGATOIRE : agences autorisées pour dashboard:read, intersectées avec les filtres
//   demandés ; une agence ou une région hors périmètre est refusée (403), jamais ajoutée.
// - Requêtes paramétrées (tagged templates), jamais de concaténation de valeurs.
// - Règle 8 : DONNÉES NON DISPONIBLES / NON CALCULABLE ; jamais de 0 de remplacement.
import { Prisma, type PrismaClient } from '@cecaw/database';
import {
  KPI_DEFINITIONS,
  THRESHOLDS,
  type KpiCode,
  type KpiQuery,
  type KpiResult,
  type ThresholdCode,
  coveragePeriod,
  doualaDayKey,
  grantedScope,
  kpiCount,
  kpiRatio,
} from '@cecaw/shared';
import { forbidden } from '../../lib/errors.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { RecoveryService } from '../recovery/recovery.service.js';

export interface Scope {
  agencyIds: string[];
  regionId: string | null;
  agentId: string | null;
  missionTypeId: string | null;
  domain: string | null;
  from: Date;
  to: Date;
  now: Date;
  snapshotDate?: string;
}

type Partial = {
  numerator: number | null;
  denominator: number | null;
  value: number | null;
  status: KpiResult['status'];
  explanation?: string | null;
  snapshotDate?: string | null;
};

const n = (v: unknown) => Number(v ?? 0);

export class KpisService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly recovery: Pick<RecoveryService, 'coverageFor'>,
  ) {}

  /** Agences autorisées ∩ filtres (agence, région). Hors périmètre : 403, jamais d'union. */
  async scopeOf(user: AuthUser, q: KpiQuery): Promise<Scope> {
    const scope = grantedScope(user.permissions, 'dashboard', 'read');
    if (!scope) throw forbidden();
    let agencies = accessibleAgencyIds(user, scope);
    if (q.agencyId) {
      if (!agencies.includes(q.agencyId))
        throw forbidden('Cette agence est hors de votre périmètre.');
      agencies = [q.agencyId];
    }
    if (q.regionId) {
      const inRegion = new Set(
        (
          await this.prisma.agency.findMany({
            where: { regionId: q.regionId },
            select: { id: true },
          })
        ).map((a) => a.id),
      );
      agencies = agencies.filter((a) => inRegion.has(a));
      if (agencies.length === 0) throw forbidden('Cette région est hors de votre périmètre.');
    }
    const now = new Date();
    const period =
      q.from && q.to
        ? { from: q.from, to: q.to }
        : coveragePeriod(
            q.referenceDate ?? doualaDayKey(now),
            await thresholdValue(this.prisma, 'DEFAULT_ANALYSIS_PERIOD_DAYS'),
          );
    return {
      agencyIds: agencies,
      regionId: q.regionId ?? null,
      agentId: q.agentId ?? null,
      missionTypeId: q.missionTypeId ?? null,
      domain: q.domain ?? null,
      from: new Date(period.from),
      to: new Date(period.to),
      now,
      ...(q.snapshotDate ? { snapshotDate: q.snapshotDate } : {}),
    };
  }

  async compute(user: AuthUser, q: KpiQuery): Promise<KpiResult[]> {
    const s = await this.scopeOf(user, q);
    const params = new Map<ThresholdCode, number>();
    for (const code of q.codes)
      for (const p of KPI_DEFINITIONS[code].parameters)
        if (!params.has(p)) params.set(p, await thresholdValue(this.prisma, p));
    const results: KpiResult[] = [];
    // K06 à K08 partagent un même calcul de couverture.
    let coverage: Awaited<ReturnType<RecoveryService['coverageFor']>> | null = null;
    const cov = async () =>
      (coverage ??= await this.recovery.coverageFor(s.agencyIds, {
        from: s.from.toISOString(),
        to: s.to.toISOString(),
        ...(s.snapshotDate ? { snapshotDate: s.snapshotDate } : {}),
      }));
    for (const code of q.codes) {
      const part = await this.one(code, s, params, cov);
      const def = KPI_DEFINITIONS[code];
      results.push({
        code,
        name: def.name,
        formula: def.formula,
        unit: def.unit,
        higherIsBetter: def.higherIsBetter,
        period: { from: s.from.toISOString(), to: s.to.toISOString() },
        snapshotDate: part.snapshotDate ?? null,
        scope: {
          agencyIds: s.agencyIds,
          regionId: s.regionId,
          agentId: s.agentId,
          missionTypeId: s.missionTypeId,
          domain: s.domain,
        },
        numerator: part.numerator,
        denominator: part.denominator,
        value: part.value,
        status: part.status,
        explanation: part.explanation ?? null,
        parameters: def.parameters.map((p) => ({
          code: p,
          value: params.get(p)!,
          provisional: THRESHOLDS[p].provisional,
        })),
        detailPath: def.detailPath,
        refreshedAt: new Date().toISOString(),
        source: def.sourceDescription,
      });
    }
    return results;
  }

  // ------------------------------------------------------------------ filtres SQL partagés

  /** Filtre des missions : périmètre (toujours) + agent, type, domaine (si demandés). */
  missionFilter(s: Scope, alias = 'm', agentColumn = Prisma.raw(`${alias}."assignedToId"`)) {
    const m = Prisma.raw(alias);
    const parts = [Prisma.sql`${m}."agencyId" = ANY(${s.agencyIds}::uuid[])`];
    if (s.agentId) parts.push(Prisma.sql`${agentColumn} = ${s.agentId}::uuid`);
    if (s.missionTypeId) parts.push(Prisma.sql`${m}."missionTypeId" = ${s.missionTypeId}::uuid`);
    if (s.domain) parts.push(Prisma.sql`t.domain::text = ${s.domain}`);
    return Prisma.join(parts, ' AND ');
  }

  private async one(
    code: KpiCode,
    s: Scope,
    params: Map<ThresholdCode, number>,
    cov: () => Promise<Awaited<ReturnType<RecoveryService['coverageFor']>>>,
  ): Promise<Partial> {
    switch (code) {
      // K01 — missions prévues dans la période, hors brouillons et annulées (D-005).
      case 'K01': {
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint }[]>`
          SELECT count(*) FILTER (WHERE m.status = 'CLOSED') AS num, count(*) AS den
          FROM "Mission" m JOIN "MissionType" t ON t.id = m."missionTypeId"
          WHERE ${this.missionFilter(s)}
            AND m.status NOT IN ('DRAFT', 'CANCELLED')
            AND m."scheduledStartAt" >= ${s.from} AND m."scheduledStartAt" < ${s.to}`;
        return kpiRatio(n(r?.num), n(r?.den));
      }
      // K02 — rapports attendus (fin de visite ou fin prévue dans la période, délai écoulé).
      case 'K02': {
        const deadline = params.get('REPORT_SUBMISSION_DEADLINE_MINUTES')!;
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint; waiting: bigint }[]>`
          WITH x AS (
            SELECT COALESCE(v."checkOutAtDevice", m."scheduledEndAt") AS ended,
                   (SELECT min(rp."submittedAtServer") FROM "Report" rp
                     WHERE rp."missionId" = m.id AND rp.status = 'SUBMITTED') AS received
            FROM "Mission" m
            JOIN "MissionType" t ON t.id = m."missionTypeId"
            LEFT JOIN "Visit" v ON v."missionId" = m.id
            WHERE ${this.missionFilter(s)} AND m.status NOT IN ('DRAFT', 'CANCELLED')
          )
          SELECT
            count(*) FILTER (WHERE received IS NOT NULL
              AND received <= ended + make_interval(mins => ${deadline}::int)
              AND (received IS NOT NULL OR ended + make_interval(mins => ${deadline}::int) <= ${s.now})) AS num,
            count(*) FILTER (WHERE received IS NOT NULL
              OR ended + make_interval(mins => ${deadline}::int) <= ${s.now}) AS den,
            count(*) FILTER (WHERE received IS NULL
              AND ended + make_interval(mins => ${deadline}::int) > ${s.now}) AS waiting
          FROM x WHERE ended >= ${s.from} AND ended < ${s.to}`;
        const out: Partial = kpiRatio(n(r?.num), n(r?.den));
        if (n(r?.waiting) > 0)
          out.explanation = `${n(r?.waiting)} rapport(s) encore dans le délai de ${deadline} min ne sont pas comptés.`;
        return out;
      }
      // K03 — rapports soumis dont le lieu de référence est vérifié (D-020).
      case 'K03': {
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint }[]>`
          SELECT count(*) FILTER (WHERE rp."gpsCoherenceStatus" = 'ON_SITE_COHERENT') AS num,
                 count(*) AS den
          FROM "Report" rp
          JOIN "Mission" m ON m.id = rp."missionId"
          JOIN "MissionType" t ON t.id = m."missionTypeId"
          LEFT JOIN LATERAL (
            SELECT l."verificationStatus" FROM "Location" l
            WHERE (m."locationId" IS NOT NULL AND l.id = m."locationId")
               OR (m."locationId" IS NULL AND l."ownerId" = m."targetId" AND l."agencyId" = m."agencyId"
                   AND l.active AND l.latitude IS NOT NULL)
            ORDER BY (l.id = m."locationId") DESC, l."verificationStatus" DESC, l."createdAt" ASC
            LIMIT 1
          ) ref ON true
          WHERE ${this.missionFilter(s, 'm', Prisma.raw('rp."authorId"'))}
            AND rp.status = 'SUBMITTED'
            AND rp."submittedAtServer" >= ${s.from} AND rp."submittedAtServer" < ${s.to}
            AND ref."verificationStatus" = 'VERIFIED'`;
        return kpiRatio(n(r?.num), n(r?.den));
      }
      // K04 — missions réalisées hors contre-vérification ; contre-visite soumise (D-020).
      case 'K04': {
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint }[]>`
          SELECT count(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM "CounterVerification" cv
                   WHERE cv."originalMissionId" = m.id AND cv.status = 'SUBMITTED')) AS num,
                 count(*) AS den
          FROM "Mission" m JOIN "MissionType" t ON t.id = m."missionTypeId"
          WHERE ${this.missionFilter(s)}
            AND t.domain <> 'CONTROL'
            AND m.status IN ('REPORT_SUBMITTED', 'CLOSED')
            AND m."completedAt" >= ${s.from} AND m."completedAt" < ${s.to}`;
        return kpiRatio(n(r?.num), n(r?.den));
      }
      // K05 — actions échues éligibles : échéance passée dans la période (D-020).
      case 'K05': {
        const until = s.to < s.now ? s.to : s.now;
        const missionParts: Prisma.Sql[] = [];
        if (s.missionTypeId)
          missionParts.push(Prisma.sql`m."missionTypeId" = ${s.missionTypeId}::uuid`);
        if (s.domain) missionParts.push(Prisma.sql`t.domain::text = ${s.domain}`);
        const missionCond = missionParts.length
          ? Prisma.sql`AND ${Prisma.join(missionParts, ' AND ')}`
          : Prisma.empty;
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint }[]>`
          SELECT count(*) FILTER (WHERE a."completedAt" IS NOT NULL AND a."completedAt" <= a."dueAt") AS num,
                 count(*) AS den
          FROM "FollowUpAction" a
          LEFT JOIN "Mission" m ON m.id = a."missionId"
          LEFT JOIN "MissionType" t ON t.id = m."missionTypeId"
          WHERE a."agencyId" = ANY(${s.agencyIds}::uuid[])
            ${s.agentId ? Prisma.sql`AND a."assignedToId" = ${s.agentId}::uuid` : Prisma.empty}
            ${missionCond}
            AND a."dueAt" >= ${s.from} AND a."dueAt" < ${until}`;
        return kpiRatio(n(r?.num), n(r?.den));
      }
      case 'K06':
      case 'K07':
      case 'K08': {
        const { snapshotDate, coverage } = await cov();
        const filtersIgnored =
          s.agentId || s.missionTypeId || s.domain
            ? 'Les filtres agent, type de mission et domaine ne s’appliquent pas à la couverture du portefeuille.'
            : null;
        const base =
          code === 'K06'
            ? kpiRatio(coverage.withAction, coverage.population)
            : code === 'K07'
              ? kpiRatio(coverage.contacted, coverage.population)
              : kpiCount(coverage.withoutAction, coverage.population !== null);
        if (coverage.state === 'DONNEES_NON_DISPONIBLES') {
          return {
            numerator: null,
            denominator: null,
            value: null,
            status: 'DONNEES_NON_DISPONIBLES',
            snapshotDate,
            explanation: 'Aucun snapshot d’impayés disponible pour ce périmètre.',
          };
        }
        return {
          ...base,
          ...(code === 'K08' ? { denominator: coverage.population } : {}),
          snapshotDate,
          explanation: filtersIgnored,
        };
      }
      // K09 — promesses échues vérifiables (D-002) ; aucune => DONNÉES NON DISPONIBLES.
      case 'K09': {
        // Dates promises = jours calendaires de Douala : bornes exprimées en jours de Douala.
        const fromDay = doualaDayKey(s.from);
        const toDay = doualaDayKey(new Date(s.to.getTime() - 1));
        const today = doualaDayKey(s.now);
        const lastDay = toDay < today ? toDay : null;
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint; pending: bigint }[]>`
          SELECT count(*) FILTER (WHERE p."verificationOutcome" = 'NOT_HONORED') AS num,
                 count(*) FILTER (WHERE p."verificationOutcome" IN ('HONORED', 'PARTIALLY_HONORED', 'NOT_HONORED')) AS den,
                 count(*) FILTER (WHERE p."verificationOutcome" IS NULL) AS pending
          FROM "PaymentPromise" p
          WHERE p."agencyId" = ANY(${s.agencyIds}::uuid[])
            ${s.agentId ? Prisma.sql`AND p."recordedById" = ${s.agentId}::uuid` : Prisma.empty}
            AND p."promisedDate" >= ${fromDay}::date
            AND ${lastDay ? Prisma.sql`p."promisedDate" <= ${lastDay}::date` : Prisma.sql`p."promisedDate" < ${today}::date`}`;
        const pending = n(r?.pending);
        const note = pending
          ? `${pending} promesse(s) échue(s) « À VÉRIFIER » exclue(s) : jamais classées non honorées sans vérification.`
          : null;
        if (n(r?.den) === 0)
          return {
            numerator: null,
            denominator: null,
            value: null,
            status: 'DONNEES_NON_DISPONIBLES',
            explanation: `Aucune promesse échue vérifiée sur la période.${note ? ` ${note}` : ''}`,
          };
        return { ...kpiRatio(n(r?.num), n(r?.den)), explanation: note };
      }
      // K10 — délai fin de visite -> saisie (heure du terminal) au-delà du seuil provisoire.
      case 'K10': {
        const max = params.get('MAX_REPORT_DELAY_MINUTES')!;
        const [r] = await this.prisma.$queryRaw<{ num: bigint; den: bigint }[]>`
          SELECT count(*) FILTER (WHERE rp."recordedAtDevice" > v."checkOutAtDevice" + make_interval(mins => ${max}::int)) AS num,
                 count(*) AS den
          FROM "Report" rp
          JOIN "Visit" v ON v.id = rp."visitId"
          JOIN "Mission" m ON m.id = rp."missionId"
          JOIN "MissionType" t ON t.id = m."missionTypeId"
          WHERE ${this.missionFilter(s, 'm', Prisma.raw('rp."authorId"'))}
            AND rp.status = 'SUBMITTED'
            AND v."checkOutAtDevice" IS NOT NULL AND rp."recordedAtDevice" IS NOT NULL
            AND rp."submittedAtServer" >= ${s.from} AND rp."submittedAtServer" < ${s.to}`;
        return {
          ...kpiRatio(n(r?.num), n(r?.den)),
          explanation: `Seuil provisoire, non homologué : ${max} min.`,
        };
      }
    }
  }
}
