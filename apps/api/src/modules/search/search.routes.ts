// Route de la recherche transversale (F-021, D-028). L'authentification suffit pour franchir
// l'endpoint ; chaque catégorie est ensuite limitée par la permission et le périmètre de sa liste.
import { searchQuerySchema, searchResultSchema } from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponses } from '../../lib/openapi.js';
import { SearchController } from './search.controller.js';
import type { SearchService } from './search.service.js';

export const searchRoutes: FastifyPluginAsyncZod<{ service: SearchService }> = async (
  app,
  { service },
) => {
  const c = new SearchController(service);

  app.get(
    '/search',
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ['Recherche'],
        summary:
          'Recherche transversale : missions, clients, prospects, lieux et actions du périmètre',
        querystring: searchQuerySchema,
        response: { 200: searchResultSchema, ...errorResponses(400, 401, 403) },
      },
    },
    c.search,
  );
};
