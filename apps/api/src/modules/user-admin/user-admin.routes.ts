import { userProfileUpdateSchema } from '@cecaw/shared';
// Routes d'administration des utilisateurs (F-023, §5.3, D-030).
import {
  adminUserListQuerySchema,
  adminUserSchema,
  userCreateSchema,
  userCreatedSchema,
  userRolesUpdateSchema,
  userScopeUpdateSchema,
  userStatusSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { listOf } from '../organizations/organizations.schemas.js';
import { UserAdminController } from './user-admin.controller.js';
import type { UserAdminService } from './user-admin.service.js';

const tags = ['Administration'];

export const userAdminRoutes: FastifyPluginAsyncZod<{ service: UserAdminService }> = async (
  app,
  { service },
) => {
  const c = new UserAdminController(service);
  const auth = (action: 'read' | 'manage') => [app.authenticate, requirePermission('user', action)];
  const write = { 200: adminUserSchema, ...errorResponses(400, 401, 403, 404, 409, 422) };

  app.get(
    '/admin/users',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Comptes dont tout le périmètre est inclus dans celui du lecteur',
        querystring: adminUserListQuerySchema,
        response: { 200: listOf(adminUserSchema), ...errorResponses(400, 401, 403) },
      },
    },
    c.list,
  );

  app.get(
    '/admin/users/:id',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Détail d’un compte',
        params: uuidParamSchema,
        response: { 200: adminUserSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.get,
  );

  app.post(
    '/admin/users',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        summary: 'Créer un compte (mot de passe provisoire remis une seule fois)',
        body: userCreateSchema,
        response: { 201: userCreatedSchema, ...errorResponses(400, 401, 403, 409, 422) },
      },
    },
    c.create,
  );

  app.put(
    '/admin/users/:id/roles',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        summary: 'Changer les rôles (motif obligatoire, audité)',
        params: uuidParamSchema,
        body: userRolesUpdateSchema,
        response: write,
      },
    },
    c.updateRoles,
  );

  app.put(
    '/admin/users/:id/scope',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        summary: 'Changer l’agence et le périmètre (historisé, motif obligatoire, audité)',
        params: uuidParamSchema,
        body: userScopeUpdateSchema,
        response: write,
      },
    },
    c.updateScope,
  );

  app.patch(
    '/admin/users/:id/profile',
    {
      preHandler: auth('manage'),
      schema: { tags, params: uuidParamSchema, body: userProfileUpdateSchema, response: write },
    },
    c.updateProfile,
  );
  app.post(
    '/admin/users/:id/reset-password',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        params: uuidParamSchema,
        body: userStatusSchema,
        response: { 200: userCreatedSchema, ...errorResponses(400, 401, 403, 404, 422) },
      },
    },
    c.resetPassword,
  );
  app.post(
    '/admin/users/:id/deactivate',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        summary: 'Désactiver un compte et révoquer immédiatement ses sessions',
        params: uuidParamSchema,
        body: userStatusSchema,
        response: write,
      },
    },
    c.deactivate,
  );

  app.post(
    '/admin/users/:id/reactivate',
    {
      preHandler: auth('manage'),
      schema: {
        tags,
        summary: 'Réactiver un compte',
        params: uuidParamSchema,
        body: userStatusSchema,
        response: write,
      },
    },
    c.reactivate,
  );
};
