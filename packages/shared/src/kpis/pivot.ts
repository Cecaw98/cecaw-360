// Tableau croisé des indicateurs K01 à K10 (D-039 lot C, D-041).
// Chaque cellule est calculée par le même moteur que les KPI, restreint au groupe de la ligne.
// Le total est recalculé sur l'ensemble : jamais une somme ni une moyenne des lignes
// (débiteurs distincts, ratios non additifs).
import { z } from 'zod';
import { KPI_STATUS_LABELS } from '../constants/index';
import { DOUALA_UTC_OFFSET, doualaDayKey } from '../utils/dates';
import { KPI_CODES, type KpiCode, kpiQuerySchema } from './index';

export const KPI_PIVOT_DIMENSIONS = [
  'agency',
  'agent',
  'domain',
  'missionType',
  'week',
  'month',
] as const;
export type KpiPivotDimension = (typeof KPI_PIVOT_DIMENSIONS)[number];

export const KPI_PIVOT_DIMENSION_LABELS: Record<KpiPivotDimension, string> = {
  agency: 'Agence',
  agent: 'Agent',
  domain: 'Domaine',
  missionType: 'Type de mission',
  week: 'Semaine',
  month: 'Mois',
};

/** Nombre maximal de lignes : au-delà, l'utilisateur doit affiner ses filtres. */
export const KPI_PIVOT_MAX_ROWS = 100;

/**
 * K06 à K08 portent sur le portefeuille d'impayés d'une agence (snapshot) : ils ne se
 * répartissent ni par agent, ni par domaine, ni par type de mission (D-041).
 */
const PORTFOLIO_KPIS: readonly KpiCode[] = ['K06', 'K07', 'K08'];
const MISSION_ONLY_DIMENSIONS: readonly KpiPivotDimension[] = ['agent', 'domain', 'missionType'];

export function kpiBreakableBy(code: KpiCode, dimension: KpiPivotDimension): boolean {
  return !(PORTFOLIO_KPIS.includes(code) && MISSION_ONLY_DIMENSIONS.includes(dimension));
}

export const KPI_NOT_BREAKABLE_EXPLANATION =
  'Indicateur du portefeuille d’impayés de l’agence : il ne se répartit pas selon cette dimension.';

const DAY_MS = 86_400_000;
/** Jour calendaire de Douala (AAAA-MM-JJ) d'un instant. */
const doualaDay = (t: number) => doualaDayKey(new Date(t));
const doualaMidnight = (day: string) => Date.parse(`${day}T00:00:00${DOUALA_UTC_OFFSET}`);
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export interface PivotPeriod {
  key: string;
  label: string;
  from: string;
  to: string;
}

/**
 * Découpe [from, to) en semaines (du lundi) ou en mois civils de Douala, tronqués aux bornes.
 * Les libellés indiquent la tranche réellement couverte.
 */
export function pivotPeriods(from: string, to: string, unit: 'week' | 'month'): PivotPeriod[] {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const out: PivotPeriod[] = [];
  let cursor = start;
  while (cursor < end) {
    const day = doualaDay(cursor);
    let next: number;
    if (unit === 'week') {
      const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // lundi = 0
      next = doualaMidnight(day) + (7 - weekday) * DAY_MS;
    } else {
      const [y, m] = day.split('-').map(Number) as [number, number];
      const ny = m === 12 ? y + 1 : y;
      const nm = m === 12 ? 1 : m + 1;
      next = doualaMidnight(`${ny}-${String(nm).padStart(2, '0')}-01`);
    }
    const stop = Math.min(next, end);
    const lastDay = doualaDay(stop - 1);
    const fmt = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7);
    const label =
      unit === 'week'
        ? `Semaine du ${fmt(day)} au ${fmt(lastDay)}`
        : `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}${
            day.slice(8) !== '01' || stop !== next ? ` (${fmt(day)} – ${fmt(lastDay)})` : ''
          }`;
    out.push({
      key: day,
      label,
      from: new Date(cursor).toISOString(),
      to: new Date(stop).toISOString(),
    });
    cursor = stop;
  }
  return out;
}

export const kpiPivotQuerySchema = kpiQuerySchema.extend({
  rows: z.enum(KPI_PIVOT_DIMENSIONS),
});
export type KpiPivotQuery = z.infer<typeof kpiPivotQuerySchema>;

export const kpiPivotCellSchema = z.object({
  status: z.enum(['OK', 'NON_CALCULABLE', 'DONNEES_NON_DISPONIBLES', 'NON_VENTILABLE']),
  value: z.number().nullable(),
  numerator: z.number().nullable(),
  denominator: z.number().nullable(),
  explanation: z.string().nullable(),
});
export type KpiPivotCell = z.infer<typeof kpiPivotCellSchema>;

export const kpiPivotResponseSchema = z.object({
  dimension: z.enum(KPI_PIVOT_DIMENSIONS),
  period: z.object({ from: z.string(), to: z.string() }),
  snapshotDate: z.string().nullable(),
  columns: z.array(
    z.object({
      code: z.enum(KPI_CODES),
      name: z.string(),
      formula: z.string(),
      unit: z.enum(['PERCENT', 'COUNT']),
      higherIsBetter: z.boolean(),
    }),
  ),
  rows: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      cells: z.record(z.string(), kpiPivotCellSchema),
    }),
  ),
  total: z.object({ cells: z.record(z.string(), kpiPivotCellSchema) }),
  refreshedAt: z.string(),
});
export type KpiPivotResponse = z.infer<typeof kpiPivotResponseSchema>;

export const KPI_PIVOT_STATUS_LABELS: Record<KpiPivotCell['status'], string> = {
  ...KPI_STATUS_LABELS,
  NON_VENTILABLE: 'Non ventilable',
};
