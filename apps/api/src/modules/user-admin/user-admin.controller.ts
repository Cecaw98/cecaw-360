import type { UserProfileUpdate } from '@cecaw/shared';
// Contrôleur de l'administration des utilisateurs : traduction HTTP <-> service, sans règle métier.
import type {
  UserCreateInput,
  UserRolesUpdateInput,
  UserScopeUpdateInput,
  UserStatusInput,
} from '@cecaw/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import type { AdminMeta, UserAdminService } from './user-admin.service.js';

type Id = { Params: { id: string } };
type ListQuery = { page: number; pageSize: number; q?: string; status?: 'ACTIVE' | 'INACTIVE' };

function userOf(request: FastifyRequest) {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
const metaOf = (request: FastifyRequest): AdminMeta => ({
  requestId: request.id,
  ipAddress: request.ip ?? null,
});

export class UserAdminController {
  constructor(private readonly service: UserAdminService) {}

  list = (request: FastifyRequest<{ Querystring: ListQuery }>) =>
    this.service.list(userOf(request), request.query);

  get = (request: FastifyRequest<Id>) => this.service.get(userOf(request), request.params.id);

  create = async (request: FastifyRequest<{ Body: UserCreateInput }>, reply: FastifyReply) => {
    const created = await this.service.create(userOf(request), request.body, metaOf(request));
    // Le mot de passe provisoire ne doit être conservé par aucun intermédiaire.
    reply.header('cache-control', 'no-store');
    return reply.code(201).send(created);
  };

  updateProfile = (request: FastifyRequest<Id & { Body: UserProfileUpdate }>) =>
    this.service.updateProfile(userOf(request), request.params.id, request.body, metaOf(request));
  resetPassword = async (
    request: FastifyRequest<Id & { Body: { reason: string } }>,
    reply: FastifyReply,
  ) => {
    reply.header('cache-control', 'no-store');
    return this.service.resetPassword(
      userOf(request),
      request.params.id,
      request.body.reason,
      metaOf(request),
    );
  };
  updateRoles = (request: FastifyRequest<Id & { Body: UserRolesUpdateInput }>) =>
    this.service.updateRoles(userOf(request), request.params.id, request.body, metaOf(request));

  updateScope = (request: FastifyRequest<Id & { Body: UserScopeUpdateInput }>) =>
    this.service.updateScope(userOf(request), request.params.id, request.body, metaOf(request));

  deactivate = (request: FastifyRequest<Id & { Body: UserStatusInput }>) =>
    this.service.setActive(
      userOf(request),
      request.params.id,
      false,
      request.body.reason,
      metaOf(request),
    );

  reactivate = (request: FastifyRequest<Id & { Body: UserStatusInput }>) =>
    this.service.setActive(
      userOf(request),
      request.params.id,
      true,
      request.body.reason,
      metaOf(request),
    );
}
