// Tableau croisé des indicateurs (D-039 lot C, D-041).
// Chaque ligne réutilise le calcul des KPI (KpisService.compute), restreint au groupe : mêmes
// formules, mêmes états, même périmètre d'agence. Le total est recalculé sur l'ensemble des
// filtres, jamais additionné à partir des lignes (débiteurs distincts, ratios non additifs).
import type { PrismaClient } from '@cecaw/database';
import {
  DOMAIN_LABELS,
  KPI_DEFINITIONS,
  KPI_NOT_BREAKABLE_EXPLANATION,
  KPI_PIVOT_MAX_ROWS,
  MISSION_DOMAINS,
  type KpiCode,
  type KpiPivotCell,
  type KpiPivotQuery,
  type KpiPivotResponse,
  type KpiQuery,
  type KpiResult,
  kpiBreakableBy,
  pivotPeriods,
} from '@cecaw/shared';
import { AppError } from '../../lib/errors.js';
import type { AuthUser } from '../../types.js';
import type { KpisService } from './kpis.service.js';

interface Group {
  key: string;
  label: string;
  /** Filtres propres à la ligne, ajoutés à ceux de la requête. */
  filter: Partial<KpiQuery>;
}

/** Nombre de lignes calculées en parallèle (pool de connexions partagé). */
const CONCURRENCY = 4;

const cellOf = (k: KpiResult): KpiPivotCell => ({
  status: k.status,
  value: k.value,
  numerator: k.numerator,
  denominator: k.denominator,
  explanation: k.explanation,
});

export class KpiPivotService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly kpis: Pick<KpisService, 'compute' | 'scopeOf'>,
  ) {}

  async pivot(user: AuthUser, q: KpiPivotQuery): Promise<KpiPivotResponse> {
    const { rows: dimension, ...base } = q;
    const scope = await this.kpis.scopeOf(user, base);
    const from = scope.from.toISOString();
    const to = scope.to.toISOString();
    const query: KpiQuery = { ...base, from, to };
    const groups = await this.groups(dimension, query, scope.agencyIds);
    if (groups.length > KPI_PIVOT_MAX_ROWS)
      throw new AppError(
        'BUSINESS_RULE',
        `Le tableau compterait ${groups.length} lignes (${KPI_PIVOT_MAX_ROWS} au plus) : affinez les filtres.`,
      );
    const breakable = q.codes.filter((c) => kpiBreakableBy(c, dimension));
    const rows: KpiPivotResponse['rows'] = new Array(groups.length);
    for (let i = 0; i < groups.length; i += CONCURRENCY)
      await Promise.all(
        groups.slice(i, i + CONCURRENCY).map(async (g, j) => {
          const results = breakable.length
            ? await this.kpis.compute(user, { ...query, ...g.filter, codes: breakable })
            : [];
          rows[i + j] = { key: g.key, label: g.label, cells: this.cells(q.codes, results) };
        }),
      );
    const totals = await this.kpis.compute(user, query);
    const total = Object.fromEntries(totals.map((k) => [k.code, cellOf(k)]));
    return {
      dimension,
      period: { from, to },
      snapshotDate: totals.find((k) => k.snapshotDate)?.snapshotDate ?? null,
      columns: q.codes.map((code) => {
        const d = KPI_DEFINITIONS[code];
        return {
          code,
          name: d.name,
          formula: d.formula,
          unit: d.unit,
          higherIsBetter: d.higherIsBetter,
        };
      }),
      rows,
      total: { cells: total },
      refreshedAt: new Date().toISOString(),
    };
  }

  private cells(codes: KpiCode[], results: KpiResult[]): Record<string, KpiPivotCell> {
    const byCode = new Map(results.map((k) => [k.code, k]));
    return Object.fromEntries(
      codes.map((code) => {
        const k = byCode.get(code);
        return [
          code,
          k
            ? cellOf(k)
            : {
                status: 'NON_VENTILABLE' as const,
                value: null,
                numerator: null,
                denominator: null,
                explanation: KPI_NOT_BREAKABLE_EXPLANATION,
              },
        ];
      }),
    );
  }

  /** Lignes du tableau, toutes dans le périmètre d'agence déjà vérifié. */
  private async groups(
    dimension: KpiPivotQuery['rows'],
    q: KpiQuery,
    agencyIds: string[],
  ): Promise<Group[]> {
    switch (dimension) {
      case 'agency': {
        const agencies = await this.prisma.agency.findMany({
          where: { id: { in: agencyIds } },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        });
        return agencies.map((a) => ({ key: a.id, label: a.name, filter: { agencyId: a.id } }));
      }
      case 'agent': {
        // Agents ayant une activité dans la période et le périmètre : missions prévues, rapports
        // soumis ou actions échues. Un agent sans activité n'apporterait que des cellules vides.
        const ids = q.agentId
          ? [q.agentId]
          : (
              await this.prisma.$queryRaw<{ id: string }[]>`
                SELECT m."assignedToId" AS id FROM "Mission" m
                 WHERE m."agencyId" = ANY(${agencyIds}::uuid[]) AND m."assignedToId" IS NOT NULL
                   AND m."scheduledStartAt" >= ${new Date(q.from!)} AND m."scheduledStartAt" < ${new Date(q.to!)}
                UNION
                SELECT r."authorId" FROM "Report" r JOIN "Mission" m ON m.id = r."missionId"
                 WHERE m."agencyId" = ANY(${agencyIds}::uuid[]) AND r.status = 'SUBMITTED'
                   AND r."submittedAtServer" >= ${new Date(q.from!)} AND r."submittedAtServer" < ${new Date(q.to!)}
                UNION
                SELECT a."assignedToId" FROM "FollowUpAction" a
                 WHERE a."agencyId" = ANY(${agencyIds}::uuid[]) AND a."assignedToId" IS NOT NULL
                   AND a."dueAt" >= ${new Date(q.from!)} AND a."dueAt" < ${new Date(q.to!)}`
            ).map((r) => r.id);
        const users = await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, firstName: true, lastName: true, employeeCode: true },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });
        return users.map((u) => ({
          key: u.id,
          label: `${u.lastName} ${u.firstName} (${u.employeeCode})`,
          filter: { agentId: u.id },
        }));
      }
      case 'domain':
        return MISSION_DOMAINS.filter((d) => !q.domain || d === q.domain).map((d) => ({
          key: d,
          label: DOMAIN_LABELS[d],
          filter: { domain: d },
        }));
      case 'missionType': {
        const types = await this.prisma.missionType.findMany({
          where: {
            ...(q.missionTypeId ? { id: q.missionTypeId } : {}),
            ...(q.domain ? { domain: q.domain } : {}),
          },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        });
        return types.map((t) => ({ key: t.id, label: t.name, filter: { missionTypeId: t.id } }));
      }
      case 'week':
      case 'month':
        return pivotPeriods(q.from!, q.to!, dimension).map((p) => ({
          key: p.key,
          label: p.label,
          filter: { from: p.from, to: p.to },
        }));
    }
  }
}
