// Contrôleur des actions de suivi : traduction HTTP <-> service, sans règle métier.
import type {
  ActionCreateInput,
  ActionListQuery,
  ActionTransition,
  ActionUpdateInput,
} from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import { type IdempotencyService, idempotencyKeyOf } from '../idempotency/idempotency.service.js';
import type { ActionsService, Meta } from './actions.service.js';

type IdParams = { Params: { id: string } };
type TransitionBody = {
  recordedAtDevice?: string;
  note?: string;
  evidenceId?: string;
  comment?: string;
};

function userOf(request: FastifyRequest) {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
const metaOf = (request: FastifyRequest): Meta => ({
  requestId: request.id,
  ipAddress: request.ip ?? null,
});

export class ActionsController {
  constructor(
    private readonly service: ActionsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  list = (request: FastifyRequest<{ Querystring: ActionListQuery }>) =>
    this.service.list(userOf(request), request.query);

  get = (request: FastifyRequest<IdParams>) =>
    this.service.detail(userOf(request), request.params.id);

  assignees = async (request: FastifyRequest<{ Querystring: { agencyId: string } }>) => ({
    items: await this.service.assignees(userOf(request), request.query.agencyId),
  });

  create = async (request: FastifyRequest<{ Body: ActionCreateInput }>, reply: FastifyReply) => {
    const user = userOf(request);
    const result = await this.idempotency.execute(
      {
        userId: user.id,
        key: idempotencyKeyOf(request),
        method: 'POST',
        route: '/actions',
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

  update = (request: FastifyRequest<IdParams & { Body: ActionUpdateInput }>) =>
    this.service.update(userOf(request), request.params.id, request.body, metaOf(request));

  /** Transition rejouable (file hors connexion) : même clé => même réponse, aucun doublon. */
  transition =
    (transition: ActionTransition) =>
    async (request: FastifyRequest<IdParams & { Body: TransitionBody }>, reply: FastifyReply) => {
      const user = userOf(request);
      const result = await this.idempotency.execute(
        {
          userId: user.id,
          key: idempotencyKeyOf(request),
          method: 'POST',
          route: `/actions/${request.params.id}/${transition}`,
          payload: request.body,
        },
        async (tx) => ({
          status: 200,
          body: await this.service.transition(
            tx,
            user,
            request.params.id,
            transition,
            request.body,
            metaOf(request),
          ),
        }),
      );
      if (result.replayed) reply.header('idempotent-replayed', 'true');
      return reply.code(result.status).send(result.body);
    };
}
