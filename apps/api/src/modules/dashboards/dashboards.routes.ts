// Tableaux de bord : indicateurs K01 à K10 (§4.27–4.29, §8). Mêmes droits que les listes :
// le périmètre d'agence filtre chaque agrégat (règle 1).
import { kpiQuerySchema, kpiResultSchema } from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import type { KpisService } from './kpis.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};

export const dashboardsRoutes: FastifyPluginAsyncZod<{ kpis: KpisService }> = async (
  app,
  { kpis },
) => {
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
};
