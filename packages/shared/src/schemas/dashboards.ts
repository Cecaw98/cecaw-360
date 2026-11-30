// Tableaux de bord Direction, comparatif des agences et Recouvrement (§4.30–4.31, F-022).
// Chaque chiffre est calculé depuis la base sur le périmètre de l'utilisateur et renvoie vers
// la liste détaillée correspondante (même périmètre, permissions revérifiées par l'API).
import { z } from 'zod';
import { PROMISE_STATUSES } from '../enums/index';
import { kpiResultSchema } from '../kpis/index';

const kpiState = z.enum(['OK', 'NON_CALCULABLE', 'DONNEES_NON_DISPONIBLES']);

export const dashboardTileSchema = z.object({
  code: z.string(),
  label: z.string(),
  value: z.number().nullable(),
  unit: z.enum(['COUNT', 'PERCENT']),
  status: kpiState,
  /** « Sur la période » ou « À ce jour » : précise ce que compte la tuile. */
  basis: z.enum(['PERIOD', 'CURRENT']),
  detailPath: z.string().nullable(),
});
export type DashboardTile = z.infer<typeof dashboardTileSchema>;

const header = {
  period: z.object({ from: z.string(), to: z.string() }),
  agencyIds: z.array(z.uuid()),
  refreshedAt: z.string(),
  source: z.string(),
};

export const overviewResponseSchema = z.object({
  ...header,
  tiles: z.array(dashboardTileSchema),
  kpis: z.array(kpiResultSchema),
  activity: z.array(
    z.object({
      day: z.string(),
      planned: z.number(),
      done: z.number(),
      reports: z.number(),
    }),
  ),
});
export type OverviewResponse = z.infer<typeof overviewResponseSchema>;

export const agenciesDashboardSchema = z.object({
  ...header,
  rows: z.array(
    z.object({
      agency: z.object({ id: z.uuid(), name: z.string(), regionName: z.string() }),
      kpis: z.array(kpiResultSchema),
    }),
  ),
});
export type AgenciesDashboard = z.infer<typeof agenciesDashboardSchema>;

export const recoveryDashboardSchema = z.object({
  ...header,
  snapshotDate: z.string().nullable(),
  kpis: z.array(kpiResultSchema),
  promises: z.object({
    recordedInPeriod: z.number(),
    byStatus: z.record(z.enum(PROMISE_STATUSES), z.number()),
    pendingVerification: z.number(),
  }),
  byAgency: z.array(
    z.object({
      agency: z.object({ id: z.uuid(), name: z.string() }),
      state: kpiState,
      population: z.number().nullable(),
      withAction: z.number().nullable(),
      contacted: z.number().nullable(),
      withoutAction: z.number().nullable(),
      coverageRate: z.number().nullable(),
      contactRate: z.number().nullable(),
    }),
  ),
  byAgent: z.array(
    z.object({
      agent: z.object({ id: z.uuid(), name: z.string(), employeeCode: z.string() }),
      interventions: z.number(),
      debtorsWithAction: z.number(),
      debtorsContacted: z.number(),
    }),
  ),
  trend: z.array(
    z.object({
      weekStart: z.string(),
      interventions: z.number(),
      debtorsVisited: z.number(),
      debtorsContacted: z.number(),
    }),
  ),
});
export type RecoveryDashboard = z.infer<typeof recoveryDashboardSchema>;
