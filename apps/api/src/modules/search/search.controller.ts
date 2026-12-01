// Contrôleur de la recherche transversale : traduction HTTP <-> service, sans règle métier.
import type { SearchQuery } from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import type { SearchService } from './search.service.js';

export class SearchController {
  constructor(private readonly service: SearchService) {}

  search = (request: FastifyRequest<{ Querystring: SearchQuery }>) => {
    if (!request.auth) throw unauthenticated();
    return this.service.search(request.auth, request.query.q, {
      requestId: request.id,
      ipAddress: request.ip ?? null,
    });
  };
}
