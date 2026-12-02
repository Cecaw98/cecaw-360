import { projectBoardStatsSchema } from '@cecaw/shared';
import { RolesService } from './roles.service.js';
import { roleCodeParamSchema, roleMatrixSchema, rolePermissionsUpdateSchema } from '@cecaw/shared';
import { AdministrationController } from './administration.controller.js';
import {
  projectTaskCreateSchema,
  projectTaskUpdateSchema,
  projectTaskQuerySchema,
  projectTaskSchema,
  thresholdParamSchema,
  thresholdSettingSchema,
  thresholdUpdateSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { requirePermission } from '../../middleware/authorize.js';
import { errorResponses } from '../../lib/openapi.js';
import type { AdministrationService } from './administration.service.js';
export const administrationRoutes: FastifyPluginAsyncZod<{
  service: AdministrationService;
}> = async (app, { service }) => {
  const controller = new AdministrationController(service);
  const roles = new RolesService(app.prisma, app.audit);
  const tags = ['Administration'];
  const errors = errorResponses(400, 401, 403, 404, 409);
  const auth = (resource: 'threshold' | 'project', action: 'read' | 'manage') => [
    app.authenticate,
    requirePermission(resource, action),
  ];
  app.get(
    '/admin/roles',
    {
      preHandler: [app.authenticate, requirePermission('role', 'read')],
      schema: {
        tags,
        response: {
          200: z.object({
            items: z.array(
              z.object({
                code: z.string(),
                name: z.string(),
                userCount: z.number(),
                permissionCount: z.number(),
                editable: z.boolean(),
              }),
            ),
          }),
          ...errors,
        },
      },
    },
    (req) => roles.list(req.auth!),
  );
  app.get(
    '/admin/roles/:code',
    {
      preHandler: [app.authenticate, requirePermission('role', 'read')],
      schema: { tags, params: roleCodeParamSchema, response: { 200: roleMatrixSchema, ...errors } },
    },
    (req) => roles.get(req.auth!, req.params.code),
  );
  app.put(
    '/admin/roles/:code/permissions',
    {
      preHandler: [app.authenticate, requirePermission('role', 'manage')],
      schema: {
        tags,
        params: roleCodeParamSchema,
        body: rolePermissionsUpdateSchema,
        response: { 200: roleMatrixSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    (req) =>
      roles.update(req.auth!, req.params.code, req.body, { requestId: req.id, ipAddress: req.ip }),
  );
  app.get(
    '/admin/settings',
    {
      preHandler: auth('threshold', 'read'),
      schema: {
        tags,
        response: {
          200: z.object({
            items: z.array(thresholdSettingSchema),
          }),
          ...errors,
        },
      },
    },
    controller.thresholds,
  );
  app.put(
    '/admin/settings/:code',
    {
      preHandler: auth('threshold', 'manage'),
      schema: {
        tags,
        params: thresholdParamSchema,
        body: thresholdUpdateSchema,
        response: { 200: z.object({ code: z.string(), value: z.number() }), ...errors },
      },
    },
    controller.updateThreshold,
  );
  app.get(
    '/admin/project/stats',
    {
      preHandler: auth('project', 'read'),
      schema: {
        tags,
        querystring: projectTaskQuerySchema,
        response: { 200: projectBoardStatsSchema, ...errors },
      },
    },
    controller.taskStats,
  );
  app.get(
    '/admin/project/tasks',
    {
      preHandler: auth('project', 'read'),
      schema: {
        tags,
        querystring: projectTaskQuerySchema,
        response: {
          200: z.object({
            items: z.array(projectTaskSchema),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
          }),
          ...errors,
        },
      },
    },
    controller.listTasks,
  );
  app.post(
    '/admin/project/tasks',
    {
      preHandler: auth('project', 'manage'),
      schema: {
        tags,
        body: projectTaskCreateSchema,
        response: { 200: projectTaskSchema, ...errors },
      },
    },
    controller.createTask,
  );
  app.patch(
    '/admin/project/tasks/:id',
    {
      preHandler: auth('project', 'manage'),
      schema: {
        tags,
        params: uuidParamSchema,
        body: projectTaskUpdateSchema,
        response: { 200: projectTaskSchema, ...errors },
      },
    },
    controller.updateTask,
  );
};
