// Exports contrôlés (§4.32) : GET /exports/:kind.csv (et .pdf pour les résultats par agence).
// Fichiers privés, non mis en cache ; chaque génération est journalisée.
import { EXPORT_KINDS, exportQuerySchema } from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError, unauthenticated } from '../../lib/errors.js';
import { requirePermission } from '../../middleware/authorize.js';
import type { ExportsService } from './exports.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};

export const exportsRoutes: FastifyPluginAsyncZod<{ service: ExportsService }> = async (
  app,
  { service },
) => {
  app.get(
    '/exports/:file',
    {
      preHandler: [app.authenticate, requirePermission('export', 'create')],
      schema: {
        tags: ['Exports'],
        summary:
          'Export CSV (planning, actions échues, résultats par agence, débiteurs) ou PDF (résultats par agence), filtré par périmètre et journalisé',
        params: z.object({
          file: z.string().regex(/^[a-z-]+\.(csv|pdf)$/, 'Nom de fichier d’export invalide.'),
        }),
        querystring: exportQuerySchema,
      },
    },
    async (request, reply) => {
      const [kind, format] = request.params.file.split('.') as [string, 'csv' | 'pdf'];
      if (!(EXPORT_KINDS as readonly string[]).includes(kind))
        throw new AppError('NOT_FOUND', 'Export inconnu.');
      if (format === 'pdf' && kind !== 'agency-results')
        throw new AppError('NOT_FOUND', 'Cet export n’existe qu’au format CSV.');
      const file = await service.generate(
        userOf(request),
        kind as (typeof EXPORT_KINDS)[number],
        request.query,
        format,
        { requestId: request.id, ipAddress: request.ip ?? null },
      );
      return reply
        .header('content-type', file.contentType)
        .header('content-disposition', `attachment; filename="${file.filename}"`)
        .header('cache-control', 'private, no-store')
        .header('x-export-rows', String(file.rows))
        .send(file.body);
    },
  );
};
