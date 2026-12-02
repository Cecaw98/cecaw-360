import {
  portfolioQuerySchema,
  portfolioLoanSchema,
  portfolioLoanSummarySchema,
  portfolioStatsSchema,
} from '@cecaw/shared';
import { loanRecordSchema } from '@cecaw/shared';
import { PROSPECT_STATUSES, paginationQuerySchema, uuidParamSchema } from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { listOf } from '../organizations/organizations.schemas.js';
import type { AuthUser } from '../../types.js';
import type { ClientsService } from './clients.service.js';

const agencyRef = z.object({ id: z.uuid(), code: z.string(), name: z.string() });
const csvUuids = z
  .union([z.uuid(), z.array(z.uuid())])
  .optional()
  .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]));

const locationSchema = z.object({
  id: z.uuid(),
  locationType: z.string(),
  description: z.string().nullable(),
  addressText: z.string().nullable(),
  neighborhood: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  accuracyMeters: z.number().nullable(),
  verificationStatus: z.string(),
});
const recentMission = z.object({
  id: z.uuid(),
  reference: z.string(),
  title: z.string(),
  status: z.string(),
  scheduledStartAt: z.string().nullable(),
});

const clientSummary = z.object({
  id: z.uuid(),
  sourceSystem: z.string(),
  sourceClientId: z.string(),
  displayName: z.string(),
  clientType: z.string(),
  status: z.string(),
  agency: agencyRef,
});
const clientDetail = clientSummary.extend({
  phone: z.string().nullable(),
  sourceSnapshotAt: z.string().nullable(),
  locations: z.array(locationSchema),
  recentMissions: z.array(recentMission),
});
const prospectSummary = z.object({
  id: z.uuid(),
  reference: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  businessName: z.string().nullable(),
  activity: z.string().nullable(),
  interest: z.string().nullable(),
  status: z.string(),
  agency: agencyRef,
});
const prospectDetail = prospectSummary.extend({
  phone: z.string().nullable(),
  qualification: z.string().nullable(),
  convertedClientId: z.uuid().nullable(),
  createdAt: z.string(),
  locations: z.array(locationSchema),
  recentMissions: z.array(recentMission),
});

const listQuery = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  agencyId: csvUuids,
});

const userOf = (r: { auth: AuthUser | null }) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};

export const clientsRoutes: FastifyPluginAsyncZod<{ service: ClientsService }> = async (
  app,
  { service },
) => {
  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'private, no-store');
  });

  const portfolioAuth = [
    app.authenticate,
    requirePermission('client', 'read'),
    requirePermission('loan', 'read'),
  ];
  const meta = (r: { id: string; ip: string }) => ({ requestId: r.id, ipAddress: r.ip });
  app.get(
    '/portfolio/loans',
    {
      preHandler: portfolioAuth,
      schema: {
        tags: ['Portefeuille'],
        querystring: portfolioQuerySchema,
        response: { 200: listOf(portfolioLoanSummarySchema), ...errorResponses(400, 401, 403) },
      },
    },
    (r) => service.portfolio(userOf(r), r.query, meta(r)),
  );
  app.get(
    '/portfolio/stats',
    {
      preHandler: portfolioAuth,
      schema: {
        tags: ['Portefeuille'],
        querystring: portfolioQuerySchema,
        response: { 200: portfolioStatsSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (r) => service.portfolioStats(userOf(r), r.query, meta(r)),
  );
  app.get(
    '/portfolio/loans/:id',
    {
      preHandler: portfolioAuth,
      schema: {
        tags: ['Portefeuille'],
        params: uuidParamSchema,
        response: { 200: portfolioLoanSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    (r) => service.portfolioDetail(userOf(r), r.params.id, meta(r)),
  );

  app.get(
    '/clients',
    {
      preHandler: [app.authenticate, requirePermission('client', 'read')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Clients du périmètre',
        querystring: listQuery,
        response: { 200: listOf(clientSummary), ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.listClients(userOf(request), request.query),
  );

  app.get(
    '/clients/:id',
    {
      preHandler: [app.authenticate, requirePermission('client', 'read')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Fiche client (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: clientDetail, ...errorResponses(400, 401, 403, 404) },
      },
    },
    (request) => service.getClient(userOf(request), request.params.id),
  );

  app.get(
    '/clients/:id/loans',
    {
      preHandler: [app.authenticate, requirePermission('loan', 'read')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Dossiers de prêts en lecture seule',
        params: uuidParamSchema,
        querystring: paginationQuerySchema,
        response: { 200: listOf(loanRecordSchema), ...errorResponses(400, 401, 403, 404) },
      },
    },
    (req) =>
      service.clientLoans(userOf(req), req.params.id, req.query, {
        requestId: req.id,
        ipAddress: req.ip,
      }),
  );

  app.get(
    '/prospects',
    {
      preHandler: [app.authenticate, requirePermission('prospect', 'read')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Prospects du périmètre',
        querystring: listQuery.extend({ status: z.enum(PROSPECT_STATUSES).optional() }),
        response: { 200: listOf(prospectSummary), ...errorResponses(400, 401, 403) },
      },
    },
    (request) => service.listProspects(userOf(request), request.query),
  );

  app.get(
    '/prospects/:id',
    {
      preHandler: [app.authenticate, requirePermission('prospect', 'read')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Fiche prospect (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: prospectDetail, ...errorResponses(400, 401, 403, 404) },
      },
    },
    (request) => service.getProspect(userOf(request), request.params.id),
  );
};
