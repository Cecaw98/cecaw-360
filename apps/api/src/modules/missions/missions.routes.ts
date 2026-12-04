import { missionBoardStatsSchema } from '@cecaw/shared';
// Routes missions (§8). Le preHandler vérifie la permission au niveau de l'endpoint ;
// le service contrôle ensuite chaque mission (périmètre, propriété, transition).
import {
  calendarDaySchema,
  duplicateCheckQuerySchema,
  duplicateWarningSchema,
  missionAssignSchema,
  missionCalendarQuerySchema,
  missionCancelSchema,
  missionCreateSchema,
  missionDetailSchema,
  missionListQuerySchema,
  missionPostponeSchema,
  missionRescheduleSchema,
  missionSummarySchema,
  supervisionStopRecordSchema,
  missionUpdateSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../../lib/openapi.js';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { listOf } from '../organizations/organizations.schemas.js';
import { IDEMPOTENCY_HEADER, type IdempotencyService } from '../idempotency/idempotency.service.js';
import { MissionsController } from './missions.controller.js';
import type { MissionsService } from './missions.service.js';

const tags = ['Missions'];

const missionTypeSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  domain: z.string(),
  requiresGps: z.boolean(),
  requiresPhoto: z.boolean(),
  requiresSupervisorReview: z.boolean(),
  spontaneousAllowed: z.boolean(),
});

const calendarResponse = z.object({
  from: z.string(),
  to: z.string(),
  totals: calendarDaySchema.omit({ date: true }),
  days: z.array(calendarDaySchema),
  refreshedAt: z.string(),
});

const workloadResponse = z.object({
  from: z.string(),
  to: z.string(),
  items: z.array(
    z.object({
      id: z.uuid(),
      employeeCode: z.string(),
      name: z.string(),
      agency: z.object({ id: z.uuid(), code: z.string(), name: z.string() }),
      roles: z.array(z.string()),
      counts: calendarDaySchema.omit({ date: true }),
    }),
  ),
});

const workloadQuery = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  agencyId: z
    .union([z.uuid(), z.array(z.uuid())])
    .optional()
    .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v])),
});

export const missionsRoutes: FastifyPluginAsyncZod<{
  service: MissionsService;
  idempotency: IdempotencyService;
}> = async (app, { service, idempotency }) => {
  const c = new MissionsController(service, idempotency);
  const auth = (resource: 'mission', action: Parameters<typeof requirePermission>[1]) => [
    app.authenticate,
    requirePermission(resource, action),
  ];
  app.get(
    '/missions/collector-portfolio',
    {
      preHandler: auth('mission', 'create'),
      schema: {
        querystring: z.object({
          agencyId: z.uuid(),
          collectorCode: z.string().max(64).optional(),
          q: z.string().max(200).optional(),
        }),
      },
    },
    (r) => service.portfolio(r.auth!, r.query.agencyId, r.query.collectorCode, r.query.q),
  );
  app.post(
    '/missions/:id/supervision-stops/:clientId',
    {
      preHandler: [app.authenticate, requirePermission('report', 'create')],
      schema: {
        tags,
        summary: 'Enregistrer un résultat de passage client dans une mission Épargne mobile',
        description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire. Les résultats « Client contrôlé » et « Client absent » sont horodatés au terminal et à la réception serveur.`,
        params: z.object({ id: z.uuid(), clientId: z.uuid() }),
        body: supervisionStopRecordSchema,
        response: {
          200: z.object({ ok: z.literal(true) }),
          ...errorResponses(400, 401, 403, 404, 409, 422),
        },
      },
    },
    c.recordStop,
  );
  const detail = { 200: missionDetailSchema, ...errorResponses(400, 401, 403, 404, 409, 422) };

  app.get(
    '/missions/board-stats',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags,
        querystring: missionListQuerySchema,
        response: { 200: missionBoardStatsSchema, ...errorResponses(400, 401, 403) },
      },
    },
    (r) => {
      if (!r.auth) throw new Error('Session requise');
      return service.boardStats(r.auth, r.query);
    },
  );

  app.get(
    '/mission-types',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags,
        summary: 'Types de mission actifs',
        response: {
          200: z.object({ items: z.array(missionTypeSchema) }),
          ...errorResponses(401, 403),
        },
      },
    },
    c.types,
  );

  app.get(
    '/missions',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags,
        summary:
          'Missions du périmètre (OWN : celles de l’agent ; AGENCY : celles des agences du périmètre)',
        querystring: missionListQuerySchema,
        response: { 200: listOf(missionSummarySchema), ...errorResponses(400, 401, 403) },
      },
    },
    c.list,
  );

  app.get(
    '/missions/calendar',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags,
        summary: 'Compteurs par jour (prévues, réalisées, reportées, annulées, en retard)',
        querystring: missionCalendarQuerySchema,
        response: { 200: calendarResponse, ...errorResponses(400, 401, 403) },
      },
    },
    c.calendar,
  );

  app.get(
    '/missions/duplicate-check',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Missions potentiellement redondantes sur une cible (alerte non bloquante, D-010)',
        querystring: duplicateCheckQuerySchema,
        response: {
          200: z.object({ items: z.array(duplicateWarningSchema) }),
          ...errorResponses(400, 401, 403),
        },
      },
    },
    c.duplicateCheck,
  );

  app.get(
    '/agents',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags: ['Agents'],
        summary: 'Agents terrain et recouvrement du périmètre, avec leur charge sur la période',
        querystring: workloadQuery,
        response: { 200: workloadResponse, ...errorResponses(400, 401, 403) },
      },
    },
    c.workload,
  );

  app.post(
    '/missions',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Créer une mission planifiée ou déclarer une sortie spontanée',
        description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire : un rejeu renvoie la même mission.`,
        body: missionCreateSchema,
        response: { 201: missionDetailSchema, ...errorResponses(400, 401, 403, 422) },
      },
    },
    c.create,
  );

  app.get(
    '/missions/:id',
    {
      preHandler: auth('mission', 'read'),
      schema: {
        tags,
        summary: 'Détail, historique et alertes (404 si hors périmètre)',
        params: uuidParamSchema,
        response: detail,
      },
    },
    c.get,
  );

  app.patch(
    '/missions/:id',
    {
      preHandler: auth('mission', 'update'),
      schema: {
        tags,
        summary: 'Modifier une mission non démarrée',
        params: uuidParamSchema,
        body: missionUpdateSchema,
        response: detail,
      },
    },
    c.update,
  );

  app.post(
    '/missions/:id/assign',
    {
      preHandler: auth('mission', 'assign'),
      schema: {
        tags,
        summary: 'Affecter ou réaffecter (motif obligatoire pour une réaffectation)',
        params: uuidParamSchema,
        body: missionAssignSchema,
        response: detail,
      },
    },
    c.assign,
  );

  app.post(
    '/missions/:id/accept',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['mission', 'start'], ['verification', 'execute']),
      ],
      schema: {
        tags,
        summary: 'Acceptation par l’agent affecté',
        params: uuidParamSchema,
        response: detail,
      },
    },
    c.accept,
  );

  app.post(
    '/missions/:id/postpone',
    {
      preHandler: auth('mission', 'postpone'),
      schema: {
        tags,
        summary: 'Reporter (motif obligatoire, nouvelle date facultative)',
        params: uuidParamSchema,
        body: missionPostponeSchema,
        response: detail,
      },
    },
    c.postpone,
  );

  app.post(
    '/missions/:id/reschedule',
    {
      preHandler: auth('mission', 'postpone'),
      schema: {
        tags,
        summary: 'Reprogrammer une mission reportée',
        params: uuidParamSchema,
        body: missionRescheduleSchema,
        response: detail,
      },
    },
    c.reschedule,
  );

  app.post(
    '/missions/:id/cancel',
    {
      preHandler: auth('mission', 'cancel'),
      schema: {
        tags,
        summary: 'Annuler (motif obligatoire ; la mission reste consultable)',
        params: uuidParamSchema,
        body: missionCancelSchema,
        response: detail,
      },
    },
    c.cancel,
  );
};
