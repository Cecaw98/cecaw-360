// Positions ponctuelles des agents (D-042) : dernière position connue et parcours reconstitué.
// Lecture seule, encadrement uniquement (field_position:read), filtrée par agence et journalisée.
import {
  fieldAgentsResponseSchema,
  itineraryQuerySchema,
  itineraryResponseSchema,
  latestPositionsQuerySchema,
  latestPositionsResponseSchema,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import type { FieldPositionsService } from './field-positions.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};
const metaOf = (r: FastifyRequest) => ({ requestId: r.id, ipAddress: r.ip ?? null });

export const fieldPositionsRoutes: FastifyPluginAsyncZod<{
  service: FieldPositionsService;
}> = async (app, { service }) => {
  const preHandler = [app.authenticate, requirePermission('field_position', 'read')];
  const tags = ['Terrain'];

  app.get(
    '/field-positions/agents',
    {
      preHandler,
      schema: {
        tags,
        querystring: latestPositionsQuerySchema,
        response: { 200: fieldAgentsResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      return service.agents(userOf(request), request.query.agencyId, metaOf(request));
    },
  );

  app.get(
    '/field-positions/latest',
    {
      preHandler,
      schema: {
        tags,
        summary:
          'Dernière position ponctuelle connue de chaque agent (début/fin de visite, photo) et terminal associé ; aucun suivi continu',
        querystring: latestPositionsQuerySchema,
        response: { 200: latestPositionsResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      return service.latest(userOf(request), request.query, metaOf(request));
    },
  );

  app.get(
    '/field-positions/itinerary',
    {
      preHandler,
      schema: {
        tags,
        summary:
          'Parcours reconstitué d’un agent sur une journée ou une période : relevés ponctuels reliés en ligne droite (pas le trajet réel)',
        querystring: itineraryQuerySchema,
        response: { 200: itineraryResponseSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      return service.itinerary(userOf(request), request.query, metaOf(request));
    },
  );
};
