// Consultation du journal d'audit (§5.5, §8 GET /audit/events, D-030).
import {
  type AuditEventQuery,
  auditEventQuerySchema,
  auditEventSchema,
  auditIntegritySchema,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { listOf } from '../organizations/organizations.schemas.js';
import type { AuditReadService } from './audit-read.service.js';

const tags = ['Audit'];

export const auditRoutes: FastifyPluginAsyncZod<{ service: AuditReadService }> = async (
  app,
  { service },
) => {
  const preHandler = [app.authenticate, requirePermission('audit', 'read')];
  const userOf = (request: FastifyRequest) => {
    if (!request.auth) throw unauthenticated();
    return request.auth;
  };

  app.get(
    '/audit/events',
    {
      preHandler,
      schema: {
        tags,
        summary: 'Événements d’audit du périmètre (sans agence : lecteurs transverses seulement)',
        querystring: auditEventQuerySchema,
        response: { 200: listOf(auditEventSchema), ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.list(userOf(request), request.query as AuditEventQuery),
  );

  app.get(
    '/audit/actions',
    {
      preHandler,
      schema: {
        tags,
        summary: 'Types d’action présents dans le périmètre',
        response: { 200: z.object({ items: z.array(z.string()) }), ...errorResponses(401, 403) },
      },
    },
    async (request) => ({ items: await service.actions(userOf(request)) }),
  );

  app.get(
    '/audit/integrity',
    {
      preHandler,
      schema: {
        tags,
        summary: 'Vérifier la chaîne d’empreintes SHA-256 du journal',
        response: { 200: auditIntegritySchema, ...errorResponses(401, 403) },
      },
    },
    (request) => service.integrity(userOf(request)),
  );
};
