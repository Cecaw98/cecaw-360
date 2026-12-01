// Routes des imports contrôlés (§8, F-024, T11, D-029).
import {
  importBatchSchema,
  importListQuerySchema,
  importPreviewSchema,
  importRejectViewSchema,
  importRequestSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { listOf } from '../organizations/organizations.schemas.js';
import { ImportsController } from './imports.controller.js';
import type { ImportsService } from './imports.service.js';

const tags = ['Imports'];
/** Le contenu du fichier (4 Mo au plus) voyage dans le corps JSON, échappé. */
const IMPORT_BODY_LIMIT = 6 * 1024 * 1024;

export const importsRoutes: FastifyPluginAsyncZod<{ service: ImportsService }> = async (
  app,
  { service },
) => {
  const c = new ImportsController(service);
  const auth = (action: 'read' | 'execute') => [
    app.authenticate,
    requirePermission('import', action),
  ];

  app.post(
    '/imports/preview',
    {
      preHandler: auth('execute'),
      bodyLimit: IMPORT_BODY_LIMIT,
      schema: {
        tags,
        summary: 'Aperçu d’un import (aucune écriture) : lignes créées, mises à jour, rejetées',
        body: importRequestSchema,
        response: { 200: importPreviewSchema, ...errorResponses(400, 401, 403, 422) },
      },
    },
    c.preview,
  );

  app.post(
    '/imports/execute',
    {
      preHandler: auth('execute'),
      bodyLimit: IMPORT_BODY_LIMIT,
      schema: {
        tags,
        summary:
          'Exécuter un import (un même fichier une seule fois ; rejets ligne par ligne ; aucune suppression)',
        body: importRequestSchema,
        response: { 201: importBatchSchema, ...errorResponses(400, 401, 403, 409, 422) },
      },
    },
    c.execute,
  );

  app.get(
    '/imports',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Historique des imports',
        querystring: importListQuerySchema,
        response: { 200: listOf(importBatchSchema), ...errorResponses(400, 401, 403) },
      },
    },
    c.list,
  );

  app.get(
    '/imports/:id',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Détail d’un import',
        params: uuidParamSchema,
        response: { 200: importBatchSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.get,
  );

  app.get(
    '/imports/:id/rejects',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Lignes rejetées d’un import, limitées au périmètre d’agence',
        params: uuidParamSchema,
        querystring: importListQuerySchema,
        response: { 200: listOf(importRejectViewSchema), ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.rejects,
  );
};
