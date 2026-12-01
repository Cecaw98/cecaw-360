// Contrôleur des imports : traduction HTTP <-> service, sans règle métier.
import type { ImportRequest } from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import type { ImportsService } from './imports.service.js';

type Page = { page: number; pageSize: number };

function userOf(request: FastifyRequest) {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}

export class ImportsController {
  constructor(private readonly service: ImportsService) {}

  preview = (request: FastifyRequest<{ Body: ImportRequest }>) =>
    this.service.preview(userOf(request), request.body);

  execute = async (request: FastifyRequest<{ Body: ImportRequest }>, reply: FastifyReply) => {
    const batch = await this.service.execute(userOf(request), request.body, {
      requestId: request.id,
      ipAddress: request.ip ?? null,
    });
    return reply.code(201).send(batch);
  };

  list = (request: FastifyRequest<{ Querystring: Page }>) =>
    this.service.list(userOf(request), request.query);

  get = (request: FastifyRequest<{ Params: { id: string } }>) =>
    this.service.get(userOf(request), request.params.id);

  rejects = (request: FastifyRequest<{ Params: { id: string }; Querystring: Page }>) =>
    this.service.rejects(userOf(request), request.params.id, request.query);
}
