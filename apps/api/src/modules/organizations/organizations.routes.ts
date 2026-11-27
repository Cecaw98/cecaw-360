// Routes : agences, zones, utilisateurs (§8). Contrôleurs minces : validation par Zod,
// règles et périmètre dans le service.
import { uuidParamSchema } from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { accessOf, requirePermission } from '../../middleware/authorize.js';
import { errorResponses } from '../../lib/openapi.js';
import {
  agencySchema,
  listOf,
  userSummarySchema,
  usersQuerySchema,
  zoneSchema,
  zonesQuerySchema,
} from './organizations.schemas.js';
import type { OrganizationsService } from './organizations.service.js';

export const organizationsRoutes: FastifyPluginAsyncZod<{ service: OrganizationsService }> = async (
  app,
  { service },
) => {
  app.get(
    '/agencies',
    {
      preHandler: [app.authenticate, requirePermission('agency', 'read')],
      schema: {
        tags: ['Organisation'],
        summary: 'Agences du périmètre de l’utilisateur',
        response: { 200: z.object({ items: z.array(agencySchema) }), ...errorResponses(401, 403) },
      },
    },
    async (request) => ({ items: await service.listAgencies(accessOf(request)) }),
  );

  app.get(
    '/agencies/:id',
    {
      preHandler: [app.authenticate, requirePermission('agency', 'read')],
      schema: {
        tags: ['Organisation'],
        summary: 'Détail d’une agence (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: agencySchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request) => service.getAgency(accessOf(request), request.params.id),
  );

  app.get(
    '/zones',
    {
      preHandler: [app.authenticate, requirePermission('zone', 'read')],
      schema: {
        tags: ['Organisation'],
        summary: 'Zones des agences du périmètre',
        querystring: zonesQuerySchema,
        response: {
          200: z.object({ items: z.array(zoneSchema) }),
          ...errorResponses(400, 401, 403),
        },
      },
    },
    async (request) => ({
      items: await service.listZones(accessOf(request), request.query.agencyId),
    }),
  );

  app.get(
    '/users',
    {
      preHandler: [app.authenticate, requirePermission('user', 'read')],
      schema: {
        tags: ['Utilisateurs'],
        summary: 'Utilisateurs des agences du périmètre',
        querystring: usersQuerySchema,
        response: { 200: listOf(userSummarySchema), ...errorResponses(400, 401, 403) },
      },
    },
    async (request) => service.listUsers(accessOf(request), request.query),
  );

  app.get(
    '/users/:id',
    {
      preHandler: [app.authenticate, requirePermission('user', 'read')],
      schema: {
        tags: ['Utilisateurs'],
        summary: 'Détail d’un utilisateur (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: userSummarySchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request) => service.getUser(accessOf(request), request.params.id),
  );
};
