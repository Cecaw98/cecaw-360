// Routes du recouvrement (§4.21–4.23, §8) : débiteurs, couverture, promesses de paiement.
// Aucune route n'écrit vers les systèmes bancaires ; aucune ne déclare un paiement.
import {
  coverageQuerySchema,
  coverageResponseSchema,
  debtorListQuerySchema,
  debtorListResponseSchema,
  promiseCreateSchema,
  promiseListQuerySchema,
  promiseVerifySchema,
  promiseViewSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import {
  IDEMPOTENCY_HEADER,
  type IdempotencyService,
  idempotencyKeyOf,
} from '../idempotency/idempotency.service.js';
import { listOf } from '../organizations/organizations.schemas.js';
import type { RecoveryService } from './recovery.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};
const metaOf = (r: FastifyRequest) => ({ requestId: r.id, ipAddress: r.ip ?? null });

export const recoveryRoutes: FastifyPluginAsyncZod<{
  service: RecoveryService;
  idempotency: IdempotencyService;
}> = async (app, { service, idempotency }) => {
  const tags = ['Recouvrement'];

  app.get(
    '/recovery/coverage',
    {
      preHandler: [app.authenticate, requirePermission('debtor', 'read')],
      schema: {
        tags,
        summary:
          'Couverture des débiteurs (P, A, C en distinct, un seul snapshot), par périmètre (F-020)',
        querystring: coverageQuerySchema,
        response: { 200: coverageResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.coverage(userOf(request), request.query),
  );

  app.get(
    '/recovery/debtors',
    {
      preHandler: [app.authenticate, requirePermission('debtor', 'read')],
      schema: {
        tags,
        summary: 'Débiteurs du snapshot : interventions, contact, actions, promesses (§4.21)',
        querystring: debtorListQuerySchema,
        response: { 200: debtorListResponseSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.debtors(userOf(request), request.query),
  );

  app.get(
    '/recovery/promises',
    {
      preHandler: [app.authenticate, requirePermission('promise', 'read')],
      schema: {
        tags,
        summary:
          'Promesses de paiement (statuts déduits des dates tant qu’elles ne sont pas vérifiées)',
        querystring: promiseListQuerySchema,
        response: { 200: listOf(promiseViewSchema), ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.promises(userOf(request), request.query),
  );

  app.get(
    '/recovery/promises/:id',
    {
      preHandler: [app.authenticate, requirePermission('promise', 'read')],
      schema: {
        tags,
        summary: 'Promesse de paiement (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: promiseViewSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    (request) => service.promise(userOf(request), request.params.id),
  );

  app.post(
    '/recovery/promises',
    {
      preHandler: [app.authenticate, requirePermission('promise', 'create')],
      schema: {
        tags,
        summary:
          'Enregistrer une promesse recueillie lors d’une mission (jamais un paiement, F-019)',
        description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire.`,
        body: promiseCreateSchema,
        response: { 201: promiseViewSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (request, reply) => {
      const user = userOf(request);
      const result = await idempotency.execute(
        {
          userId: user.id,
          key: idempotencyKeyOf(request),
          method: 'POST',
          route: '/recovery/promises',
          payload: request.body,
        },
        async (tx) => ({
          status: 201,
          body: await service.createPromise(tx, user, request.body, metaOf(request)),
        }),
      );
      if (result.replayed) reply.header('idempotent-replayed', 'true');
      return reply.code(201).send(result.body);
    },
  );

  app.post(
    '/recovery/promises/:id/verify',
    {
      preHandler: [app.authenticate, requirePermission('promise', 'verify')],
      schema: {
        tags,
        summary:
          'Vérification manuelle par un tiers : résultat, montant constaté, date et source (D-002)',
        params: uuidParamSchema,
        body: promiseVerifySchema,
        response: { 200: promiseViewSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request) =>
      service.verifyPromise(userOf(request), request.params.id, request.body, metaOf(request)),
  );
};
