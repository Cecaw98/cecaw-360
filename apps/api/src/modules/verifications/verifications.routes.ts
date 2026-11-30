// Routes des contre-vérifications (§4.19, §8) : création depuis un rapport soumis, lecture,
// comparaison des constats et qualification des écarts. L'exécution passe par les routes
// ordinaires de mission, de visite et de rapport (D-022).
import {
  discrepancyQualifySchema,
  eligibleVerifierSchema,
  fieldCodeParamSchema,
  uuidParamSchema,
  verificationCreateSchema,
  verificationDetailSchema,
  verificationListQuerySchema,
  verificationSummarySchema,
} from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { IDEMPOTENCY_HEADER, type IdempotencyService } from '../idempotency/idempotency.service.js';
import { listOf } from '../organizations/organizations.schemas.js';
import { VerificationsController } from './verifications.controller.js';
import type { VerificationsService } from './verifications.service.js';

const tags = ['Contre-vérifications'];

export const verificationsRoutes: FastifyPluginAsyncZod<{
  service: VerificationsService;
  idempotency: IdempotencyService;
}> = async (app, { service, idempotency }) => {
  const c = new VerificationsController(service, idempotency);
  const auth = (action: 'read' | 'create' | 'review') => [
    app.authenticate,
    requirePermission('verification', action),
  ];
  const detail = {
    200: verificationDetailSchema,
    ...errorResponses(400, 401, 403, 404, 409, 422),
  };

  app.get(
    '/verifications',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Contre-vérifications du périmètre d’agence',
        querystring: verificationListQuerySchema,
        response: { 200: listOf(verificationSummarySchema), ...errorResponses(400, 401, 403) },
      },
    },
    c.list,
  );

  app.get(
    '/verifications/eligible-verifiers',
    {
      preHandler: auth('create'),
      schema: {
        tags,
        summary: 'Contrôleurs habilités et indépendants du rapport (ni auteur, ni agent affecté)',
        querystring: z.object({ reportId: z.uuid() }),
        response: {
          200: z.object({ items: z.array(eligibleVerifierSchema) }),
          ...errorResponses(400, 401, 403, 404),
        },
      },
    },
    c.eligible,
  );

  app.post(
    '/verifications',
    {
      preHandler: auth('create'),
      schema: {
        tags,
        summary: 'Créer une contre-vérification indépendante d’un rapport soumis (F-014)',
        description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire : un rejeu renvoie la même contre-vérification.`,
        body: verificationCreateSchema,
        response: {
          201: verificationDetailSchema,
          ...errorResponses(400, 401, 403, 404, 409, 422),
        },
      },
    },
    c.create,
  );

  app.get(
    '/verifications/:id',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Contre-vérification et comparaison des constats (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: verificationDetailSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.get,
  );

  app.get(
    '/verifications/:id/compare',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'CONSTAT INITIAL | CONSTAT SUPERVISEUR | ÉCART (F-015)',
        params: uuidParamSchema,
        response: { 200: verificationDetailSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.get,
  );

  app.patch(
    '/verifications/:id/discrepancies/:fieldCode',
    {
      preHandler: auth('review'),
      schema: {
        tags,
        summary: 'Fixer la gravité d’un écart et la commenter (jamais déduite, D-022)',
        params: fieldCodeParamSchema,
        body: discrepancyQualifySchema,
        response: detail,
      },
    },
    c.qualify,
  );
};
