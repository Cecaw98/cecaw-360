// Tableaux de bord : indicateurs K01 à K10 (§4.27–4.29, §8). Mêmes droits que les listes :
// le périmètre d'agence filtre chaque agrégat (règle 1).
import {
  agenciesDashboardSchema,
  kpiPivotQuerySchema,
  kpiPivotResponseSchema,
  kpiQuerySchema,
  kpiResultSchema,
  overviewResponseSchema,
  recoveryDashboardSchema,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import type { DashboardsService } from './dashboards.service.js';
import type { KpiPivotService } from './kpi-pivot.service.js';
import type { KpisService } from './kpis.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};

export const dashboardsRoutes: FastifyPluginAsyncZod<{
  kpis: KpisService;
  pivot: KpiPivotService;
  dashboards: DashboardsService;
}> = async (app, { kpis, pivot, dashboards }) => {
  app.get(
    '/dashboard/kpis',
    {
      preHandler: [app.authenticate, requirePermission('dashboard', 'read')],
      schema: {
        tags: ['Tableaux de bord'],
        summary:
          'Indicateurs K01 à K10 calculés depuis la base, filtrés par périmètre (formule, numérateur, dénominateur, état)',
        querystring: kpiQuerySchema,
        response: {
          200: z.object({ items: z.array(kpiResultSchema) }),
          ...errorResponses(400, 401, 403),
        },
      },
    },
    async (request) => ({ items: await kpis.compute(userOf(request), request.query) }),
  );

  app.get(
    '/dashboard/kpis/pivot',
    {
      preHandler: [app.authenticate, requirePermission('dashboard', 'read')],
      schema: {
        tags: ['Tableaux de bord'],
        summary:
          'Tableau croisé K01 à K10 par agence, agent, domaine, type de mission, semaine ou mois ; total recalculé, jamais additionné (D-041)',
        querystring: kpiPivotQuerySchema,
        response: { 200: kpiPivotResponseSchema, ...errorResponses(400, 401, 403, 422) },
      },
    },
    (request) => pivot.pivot(userOf(request), request.query),
  );

  const auth = [app.authenticate, requirePermission('dashboard', 'read')];
  const tags = ['Tableaux de bord'];
  app.get(
    '/dashboard/supervision-objectives',
    {
      preHandler: auth,
      schema: {
        tags,
        summary:
          'Repères provisoires des sorties de supervision Épargne mobile, par superviseur et dans le périmètre autorisé',
        querystring: z.object({ month: z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/) }),
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              monthly: z.number(),
              annual: z.number(),
              scheduledDays: z.number(),
            }),
          ),
          ...errorResponses(400, 401, 403),
        },
      },
    },
    (request) => dashboards.supervisionObjectives(userOf(request), request.query.month),
  );
  app.get(
    '/dashboard/overview',
    {
      preHandler: auth,
      schema: {
        tags,
        summary: 'Tableau de bord Direction (§4.30) : tuiles, KPI, évolution de l’activité',
        querystring: kpiQuerySchema,
        response: { 200: overviewResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (request) => dashboards.overview(userOf(request), request.query),
  );
  app.get(
    '/dashboard/agencies',
    {
      preHandler: auth,
      schema: {
        tags,
        summary: 'Comparatif des agences du périmètre (KPI par agence)',
        querystring: kpiQuerySchema,
        response: { 200: agenciesDashboardSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (request) => dashboards.agencies(userOf(request), request.query),
  );
  app.get(
    '/dashboard/recovery',
    {
      preHandler: auth,
      schema: {
        tags,
        summary:
          'Tableau de bord Recouvrement (§4.31) : couverture, promesses, répartition par agence et par agent, tendance',
        querystring: kpiQuerySchema,
        response: { 200: recoveryDashboardSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (request) => dashboards.recoveryDashboard(userOf(request), request.query),
  );
};
