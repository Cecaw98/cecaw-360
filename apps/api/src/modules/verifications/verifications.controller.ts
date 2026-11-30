// Contrôleur des contre-vérifications : traduction HTTP <-> service, sans règle métier.
import type {
  DiscrepancyQualifyInput,
  VerificationCreateInput,
  VerificationListQuery,
} from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import { type IdempotencyService, idempotencyKeyOf } from '../idempotency/idempotency.service.js';
import type { Meta, VerificationsService } from './verifications.service.js';

type IdParams = { Params: { id: string } };

function userOf(request: FastifyRequest) {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
const metaOf = (request: FastifyRequest): Meta => ({
  requestId: request.id,
  ipAddress: request.ip ?? null,
});

export class VerificationsController {
  constructor(
    private readonly service: VerificationsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  list = (request: FastifyRequest<{ Querystring: VerificationListQuery }>) =>
    this.service.list(userOf(request), request.query);

  get = (request: FastifyRequest<IdParams>) =>
    this.service.detail(userOf(request), request.params.id);

  eligible = async (request: FastifyRequest<{ Querystring: { reportId: string } }>) => ({
    items: await this.service.eligibleVerifiers(userOf(request), request.query.reportId),
  });

  create = async (
    request: FastifyRequest<{ Body: VerificationCreateInput }>,
    reply: FastifyReply,
  ) => {
    const user = userOf(request);
    const result = await this.idempotency.execute(
      {
        userId: user.id,
        key: idempotencyKeyOf(request),
        method: 'POST',
        route: '/verifications',
        payload: request.body,
      },
      async (tx) => ({
        status: 201,
        body: await this.service.create(tx, user, request.body, metaOf(request)),
      }),
    );
    if (result.replayed) reply.header('idempotent-replayed', 'true');
    return reply.code(result.status).send(result.body);
  };

  qualify = (
    request: FastifyRequest<{
      Params: { id: string; fieldCode: string };
      Body: DiscrepancyQualifyInput;
    }>,
  ) =>
    this.service.qualify(
      userOf(request),
      request.params.id,
      request.params.fieldCode,
      request.body,
      metaOf(request),
    );
}
