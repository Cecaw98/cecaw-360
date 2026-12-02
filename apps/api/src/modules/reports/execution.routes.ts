import {
  clientPlacesCreateSchema,
  guaranteeCreateSchema,
  guarantorCreateSchema,
} from '@cecaw/shared';
// Routes de l'exécution terrain (module 2) : visites, rapports, preuves, prospects, lieux.
// Toutes les créations rejouables depuis la file hors connexion exigent un Idempotency-Key.
import { createHash } from 'node:crypto';
import {
  addendumSchema,
  locationCreateSchema,
  locationUpdateSchema,
  missionStartSchema,
  paginationQuerySchema,
  prospectCreateSchema,
  prospectUpdateSchema,
  reportCreateSchema,
  reportDetailSchema,
  reportReviewSchema,
  reportSaveSchema,
  reportSubmitSchema,
  uuidParamSchema,
  visitCheckOutSchema,
} from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError, unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import type { AuthUser } from '../../types.js';
import type { EvidenceService } from '../evidence/evidence.service.js';
import { type FieldService, locationListQuerySchema } from '../field/field.service.js';
import { type IdempotencyService, idempotencyKeyOf } from '../idempotency/idempotency.service.js';
import { renderReportPdf } from './report-pdf.js';
import type { ReportsService } from './reports.service.js';
import type { VisitsService } from './visits.service.js';

interface Deps {
  visits: VisitsService;
  reports: ReportsService;
  evidence: EvidenceService;
  field: FieldService;
  idempotency: IdempotencyService;
}

const userOf = (r: FastifyRequest): AuthUser => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};
const metaOf = (r: FastifyRequest) => ({ requestId: r.id, ipAddress: r.ip ?? null });

const visitSchema = z.object({
  id: z.uuid(),
  missionId: z.uuid(),
  checkInAtDevice: z.string().nullable(),
  checkInReceivedAtServer: z.string().nullable(),
  checkOutAtDevice: z.string().nullable(),
  checkOutReceivedAtServer: z.string().nullable(),
  checkInGps: z
    .object({ latitude: z.number(), longitude: z.number(), accuracyMeters: z.number() })
    .nullable(),
  checkOutGps: z
    .object({ latitude: z.number(), longitude: z.number(), accuracyMeters: z.number() })
    .nullable(),
  checkInGpsUnavailableReason: z.string().nullable(),
  checkOutGpsUnavailableReason: z.string().nullable(),
  offline: z.boolean(),
});

export const executionRoutes: FastifyPluginAsyncZod<Deps> = async (app, deps) => {
  /** Exécute une création sous idempotence et renvoie le statut enregistré. */
  async function idempotent<T>(
    request: FastifyRequest,
    reply: FastifyReply,
    route: string,
    payload: unknown,
    status: number,
    fn: (tx: Parameters<Parameters<IdempotencyService['execute']>[1]>[0]) => Promise<T>,
  ) {
    const user = userOf(request);
    const result = await deps.idempotency.execute(
      { userId: user.id, key: idempotencyKeyOf(request), method: request.method, route, payload },
      async (tx) => ({ status, body: await fn(tx) }),
    );
    if (result.replayed) reply.header('idempotent-replayed', 'true');
    return reply.code(result.status).send(result.body);
  }

  const tagsVisit = ['Exécution terrain'];
  const tagsReport = ['Rapports'];

  // ---------------------------------------------------------------- visites
  app.post(
    '/missions/:id/start',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['mission', 'start'], ['verification', 'execute']),
      ],
      schema: {
        tags: tagsVisit,
        summary: 'Démarrer la mission (check-in) avec position GPS ponctuelle ou motif d’absence',
        params: uuidParamSchema,
        body: missionStartSchema,
        response: { 201: visitSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request, reply) =>
      idempotent(request, reply, `/missions/${request.params.id}/start`, request.body, 201, (tx) =>
        deps.visits.start(tx, userOf(request), request.params.id, request.body, metaOf(request)),
      ),
  );

  app.post(
    '/visits/:id/check-out',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['mission', 'start'], ['verification', 'execute']),
      ],
      schema: {
        tags: tagsVisit,
        summary: 'Terminer la visite (check-out) avec position GPS ponctuelle ou motif d’absence',
        params: uuidParamSchema,
        body: visitCheckOutSchema,
        response: { 200: visitSchema, ...errorResponses(400, 401, 403, 404, 409) },
      },
    },
    (request, reply) =>
      idempotent(
        request,
        reply,
        `/visits/${request.params.id}/check-out`,
        request.body,
        200,
        (tx) =>
          deps.visits.checkOut(
            tx,
            userOf(request),
            request.params.id,
            request.body,
            metaOf(request),
          ),
      ),
  );

  // ---------------------------------------------------------------- rapports
  app.get(
    '/reports',
    {
      preHandler: [app.authenticate, requirePermission('report', 'read')],
      schema: {
        tags: tagsReport,
        summary: 'Rapports du périmètre (OWN : ses rapports)',
        querystring: paginationQuerySchema.extend({
          missionId: z.uuid().optional(),
          status: z.enum(['DRAFT', 'SUBMITTED']).optional(),
          coherence: z.string().optional(),
          review: z.string().optional(),
        }),
      },
    },
    (request) => deps.reports.list(userOf(request), request.query),
  );

  app.post(
    '/reports',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['report', 'create'], ['verification', 'execute']),
      ],
      schema: {
        tags: tagsReport,
        summary: 'Créer le brouillon du rapport d’une mission démarrée',
        body: reportCreateSchema,
        response: { 201: reportDetailSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request, reply) =>
      idempotent(request, reply, '/reports', request.body, 201, (tx) =>
        deps.reports.create(tx, userOf(request), request.body, metaOf(request)),
      ),
  );

  app.get(
    '/reports/:id',
    {
      preHandler: [app.authenticate, requirePermission('report', 'read')],
      schema: {
        tags: tagsReport,
        summary: 'Rapport, versions, addenda, cohérence (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: reportDetailSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    (request) => deps.reports.detail(userOf(request), request.params.id),
  );

  app.patch(
    '/reports/:id',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['report', 'create'], ['verification', 'execute']),
      ],
      schema: {
        tags: tagsReport,
        summary: 'Sauvegarder le brouillon (refusé après soumission : 409)',
        params: uuidParamSchema,
        body: reportSaveSchema,
        response: { 200: reportDetailSchema, ...errorResponses(400, 401, 403, 404, 409) },
      },
    },
    (request) => deps.reports.saveDraft(userOf(request), request.params.id, request.body),
  );

  app.post(
    '/reports/:id/submit',
    {
      preHandler: [
        app.authenticate,
        requireAnyPermission(['report', 'submit'], ['verification', 'execute']),
      ],
      schema: {
        tags: tagsReport,
        summary: 'Soumettre : rapport figé, haché, cohérence calculée (D-014)',
        params: uuidParamSchema,
        body: reportSubmitSchema,
        response: { 200: reportDetailSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (request, reply) => {
      const receivedAt = new Date();
      return idempotent(
        request,
        reply,
        `/reports/${request.params.id}/submit`,
        request.body,
        200,
        (tx) =>
          deps.reports.submit(tx, userOf(request), request.params.id, request.body, {
            ...metaOf(request),
            receivedAt,
          }),
      );
    },
  );

  app.post(
    '/reports/:id/addenda',
    {
      preHandler: [app.authenticate, requirePermission('report', 'addendum')],
      schema: {
        tags: tagsReport,
        summary: 'Ajouter un addendum motivé à un rapport soumis',
        params: uuidParamSchema,
        body: addendumSchema,
        response: { 201: reportDetailSchema, ...errorResponses(400, 401, 403, 404, 422) },
      },
    },
    (request, reply) =>
      idempotent(request, reply, `/reports/${request.params.id}/addenda`, request.body, 201, (tx) =>
        deps.reports.addendum(
          tx,
          userOf(request),
          request.params.id,
          request.body,
          metaOf(request),
        ),
      ),
  );

  app.post(
    '/reports/:id/review',
    {
      preHandler: [app.authenticate, requirePermission('report', 'review')],
      schema: {
        tags: tagsReport,
        summary: 'Relecture hiérarchique (pas par l’auteur) ; clôture des types concernés',
        params: uuidParamSchema,
        body: reportReviewSchema,
        response: { 200: reportDetailSchema, ...errorResponses(400, 401, 403, 404, 422) },
      },
    },
    (request) =>
      deps.reports.review(userOf(request), request.params.id, request.body, metaOf(request)),
  );

  app.get(
    '/reports/:id/pdf',
    {
      preHandler: [app.authenticate, requirePermission('report', 'read')],
      schema: {
        tags: tagsReport,
        summary: 'Compte rendu PDF (export journalisé)',
        params: uuidParamSchema,
      },
    },
    async (request, reply) => {
      const user = userOf(request);
      const report = await deps.reports.detail(user, request.params.id);
      if (report.status !== 'SUBMITTED')
        throw new AppError('BUSINESS_RULE', 'Le PDF n’est disponible que pour un rapport soumis.');
      const pdf = await renderReportPdf(report, {
        exportedBy: `${user.firstName} ${user.lastName} (${user.employeeCode})`,
        demo: app.config.APP_MODE === 'DEMO',
      });
      await request.server.prisma.$transaction((tx) =>
        app.audit.appendWithin(tx, {
          actorId: user.id,
          action: 'REPORT_PDF_EXPORTED',
          entityType: 'Report',
          entityId: report.id,
          agencyId: report.mission.agency.id,
          requestId: request.id,
          ipAddress: request.ip ?? null,
        }),
      );
      return reply
        .header('content-type', 'application/pdf')
        .header(
          'content-disposition',
          `inline; filename="compte-rendu-${report.mission.reference}.pdf"`,
        )
        .header('cache-control', 'private, no-store')
        .send(pdf);
    },
  );

  // ---------------------------------------------------------------- preuves
  app.post(
    '/evidence',
    {
      preHandler: [app.authenticate, requirePermission('evidence', 'create')],
      schema: {
        tags: tagsReport,
        summary:
          'Téléverser une photo (multipart : reportId, capturedAtDevice, latitude, longitude, accuracyMeters, file)',
      },
    },
    async (request, reply) => {
      const fields: Record<string, string> = {};
      let file: { name: string; data: Buffer } | null = null;
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (file) throw new AppError('VALIDATION_ERROR', 'Une seule photo par envoi.');
          const data = await part.toBuffer().catch(() => {
            throw new AppError(
              'VALIDATION_ERROR',
              'Photo trop volumineuse (maximum 5 Mo après compression).',
            );
          });
          file = { name: part.filename || 'photo', data };
        } else if (typeof part.value === 'string') {
          fields[part.fieldname] = part.value;
        }
      }
      const parsed = z
        .object({
          reportId: z.uuid({ error: 'Rapport requis.' }),
          capturedAtDevice: z.iso.datetime({ offset: true }).optional(),
          latitude: z.coerce.number().min(-90).max(90).optional(),
          longitude: z.coerce.number().min(-180).max(180).optional(),
          accuracyMeters: z.coerce.number().min(0).optional(),
        })
        .safeParse(fields);
      if (!parsed.success)
        throw new AppError(
          'VALIDATION_ERROR',
          'Les données envoyées sont invalides.',
          parsed.error.issues,
        );
      if (!file) throw new AppError('VALIDATION_ERROR', 'Aucune photo reçue.');
      const sha = createHash('sha256').update(file.data).digest('hex');
      const upload = { ...parsed.data, fileName: file.name, data: file.data };
      return idempotent(request, reply, '/evidence', { ...parsed.data, sha }, 201, (tx) =>
        deps.evidence.create(tx, userOf(request), upload, metaOf(request)),
      );
    },
  );

  app.get(
    '/evidence/:id',
    {
      preHandler: [app.authenticate, requirePermission('evidence', 'read')],
      schema: {
        tags: tagsReport,
        summary: 'Lire une photo (aucune URL publique ; droits du rapport)',
        params: uuidParamSchema,
      },
    },
    async (request, reply) => {
      const { evidence, data } = await deps.evidence.read(userOf(request), request.params.id);
      return reply
        .header('content-type', evidence.mimeType)
        .header('cache-control', 'private, no-store')
        .header('x-content-sha256', evidence.sha256)
        .send(data);
    },
  );

  // ---------------------------------------------------------------- prospects et lieux
  app.post(
    '/prospects',
    {
      preHandler: [app.authenticate, requirePermission('prospect', 'create')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Créer un prospect sur le terrain (avec son lieu)',
        body: prospectCreateSchema,
      },
    },
    (request, reply) =>
      idempotent(request, reply, '/prospects', request.body, 201, (tx) =>
        deps.field.createProspect(tx, userOf(request), request.body, metaOf(request)),
      ),
  );

  app.post(
    '/clients/:id/locations',
    {
      preHandler: [app.authenticate, requirePermission('location', 'create')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Ajouter les localisations du client et de ses dossiers',
        params: uuidParamSchema,
        body: clientPlacesCreateSchema,
      },
    },
    (req, reply) =>
      idempotent(req, reply, `/clients/${req.params.id}/locations`, req.body, 201, (tx) =>
        deps.field.createClientLocations(tx, userOf(req), req.params.id, req.body, metaOf(req)),
      ),
  );

  // D-041 : garanties et cautions déclarées sur le terrain (jamais écrites dans le système
  // bancaire, jamais fusionnées avec les références importées).
  app.post(
    '/loans/:id/guarantees',
    {
      preHandler: [app.authenticate, requirePermission('guarantee', 'create')],
      schema: {
        tags: ['Clients et prospects'],
        summary:
          'Déclarer une garantie sur un crédit (saisie terrain CECAW 360, non rapprochée du système bancaire)',
        params: uuidParamSchema,
        body: guaranteeCreateSchema,
      },
    },
    (req, reply) =>
      idempotent(req, reply, `/loans/${req.params.id}/guarantees`, req.body, 201, (tx) =>
        deps.field.createGuarantee(tx, userOf(req), req.params.id, req.body, metaOf(req)),
      ),
  );

  app.post(
    '/loans/:id/guarantors',
    {
      preHandler: [app.authenticate, requirePermission('guarantee', 'create')],
      schema: {
        tags: ['Clients et prospects'],
        summary:
          'Déclarer une caution sur un crédit (saisie terrain CECAW 360, non rapprochée du système bancaire)',
        params: uuidParamSchema,
        body: guarantorCreateSchema,
      },
    },
    (req, reply) =>
      idempotent(req, reply, `/loans/${req.params.id}/guarantors`, req.body, 201, (tx) =>
        deps.field.createGuarantor(tx, userOf(req), req.params.id, req.body, metaOf(req)),
      ),
  );

  app.patch(
    '/prospects/:id',
    {
      preHandler: [app.authenticate, requirePermission('prospect', 'update')],
      schema: {
        tags: ['Clients et prospects'],
        summary: 'Mettre à jour un prospect',
        params: uuidParamSchema,
        body: prospectUpdateSchema,
      },
    },
    (request) =>
      deps.field.updateProspect(userOf(request), request.params.id, request.body, metaOf(request)),
  );

  app.get(
    '/locations',
    {
      preHandler: [app.authenticate, requirePermission('location', 'read')],
      schema: {
        tags: ['Lieux'],
        summary: 'Lieux du périmètre',
        querystring: locationListQuerySchema,
      },
    },
    (request) => deps.field.listLocations(userOf(request), request.query),
  );

  app.post(
    '/locations',
    {
      preHandler: [app.authenticate, requirePermission('location', 'create')],
      schema: {
        tags: ['Lieux'],
        summary: 'Créer un lieu pour un client ou un prospect accessible',
        body: locationCreateSchema,
      },
    },
    (request, reply) =>
      idempotent(request, reply, '/locations', request.body, 201, (tx) =>
        deps.field.createLocation(tx, userOf(request), request.body, metaOf(request)),
      ),
  );

  app.patch(
    '/locations/:id',
    {
      preHandler: [app.authenticate, requirePermission('location', 'update')],
      schema: {
        tags: ['Lieux'],
        summary: 'Modifier un lieu (motif obligatoire, historisé)',
        params: uuidParamSchema,
        body: locationUpdateSchema,
      },
    },
    (request) =>
      deps.field.updateLocation(userOf(request), request.params.id, request.body, metaOf(request)),
  );

  app.get(
    '/locations/:id/history',
    {
      preHandler: [app.authenticate, requirePermission('location', 'read')],
      schema: {
        tags: ['Lieux'],
        summary: 'Historique des modifications d’un lieu',
        params: uuidParamSchema,
      },
    },
    (request) => deps.field.history(userOf(request), request.params.id),
  );
};
