// Contrôleur missions : traduction HTTP <-> service, sans règle métier.
import type {
  MissionCreateInput,
  MissionListQuery,
  MissionUpdateInput,
  SupervisionStopRecordInput,
} from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import { type IdempotencyService, idempotencyKeyOf } from '../idempotency/idempotency.service.js';
import type { Meta, MissionsService } from './missions.service.js';

type IdParams = { Params: { id: string } };
type StopParams = { Params: { id: string; clientId: string } };

function userOf(request: FastifyRequest) {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
const metaOf = (request: FastifyRequest): Meta => ({
  requestId: request.id,
  ipAddress: request.ip ?? null,
});

export class MissionsController {
  constructor(
    private readonly service: MissionsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  list = (request: FastifyRequest<{ Querystring: MissionListQuery }>) =>
    this.service.list(userOf(request), request.query);

  get = (request: FastifyRequest<IdParams>) => this.service.get(userOf(request), request.params.id);

  types = async () => ({ items: await this.service.missionTypes() });

  calendar = (
    request: FastifyRequest<{
      Querystring: {
        from: string;
        to: string;
        agencyId?: string[];
        agentId?: string;
        domain?: string;
      };
    }>,
  ) => this.service.calendar(userOf(request), request.query);

  workload = (
    request: FastifyRequest<{ Querystring: { from: string; to: string; agencyId?: string[] } }>,
  ) => this.service.workload(userOf(request), request.query);

  duplicateCheck = async (
    request: FastifyRequest<{
      Querystring: {
        targetType: string;
        targetId: string;
        scheduledStartAt: string;
        excludeMissionId?: string;
      };
    }>,
  ) => ({ items: await this.service.duplicateCheck(userOf(request), request.query) });

  create = async (request: FastifyRequest<{ Body: MissionCreateInput }>, reply: FastifyReply) => {
    const user = userOf(request);
    const result = await this.idempotency.execute(
      {
        userId: user.id,
        key: idempotencyKeyOf(request),
        method: 'POST',
        route: '/missions',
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

  recordStop = async (
    request: FastifyRequest<StopParams & { Body: SupervisionStopRecordInput }>,
    reply: FastifyReply,
  ) => {
    const user = userOf(request);
    const receivedAt = new Date();
    const route = `/missions/${request.params.id}/supervision-stops/${request.params.clientId}`;
    const result = await this.idempotency.execute(
      {
        userId: user.id,
        key: idempotencyKeyOf(request),
        method: 'POST',
        route,
        payload: request.body,
      },
      async (tx) => ({
        status: 200,
        body: await this.service.recordStop(
          tx,
          user,
          request.params.id,
          request.params.clientId,
          request.body,
          { ...metaOf(request), receivedAt },
        ),
      }),
    );
    if (result.replayed) reply.header('idempotent-replayed', 'true');
    return reply.code(result.status).send(result.body);
  };

  update = (request: FastifyRequest<IdParams & { Body: MissionUpdateInput }>) =>
    this.service.update(userOf(request), request.params.id, request.body, metaOf(request));

  assign = (request: FastifyRequest<IdParams & { Body: { agentId: string; reason?: string } }>) =>
    this.service.assign(userOf(request), request.params.id, request.body, metaOf(request));

  accept = (request: FastifyRequest<IdParams>) =>
    this.service.accept(userOf(request), request.params.id, metaOf(request));

  postpone = (
    request: FastifyRequest<
      IdParams & { Body: { reason: string; scheduledStartAt?: string; scheduledEndAt?: string } }
    >,
  ) => this.service.postpone(userOf(request), request.params.id, request.body, metaOf(request));

  reschedule = (
    request: FastifyRequest<
      IdParams & { Body: { scheduledStartAt: string; scheduledEndAt: string; reason?: string } }
    >,
  ) => this.service.reschedule(userOf(request), request.params.id, request.body, metaOf(request));

  cancel = (request: FastifyRequest<IdParams & { Body: { reason: string } }>) =>
    this.service.cancel(userOf(request), request.params.id, request.body, metaOf(request));
}
