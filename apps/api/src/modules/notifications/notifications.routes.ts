// Notifications internes (D-021) et alertes calculées (§4.20) de l'utilisateur connecté.
import {
  alertsResponseSchema,
  notificationListQuerySchema,
  notificationSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { unauthenticated } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import type { AlertsService } from '../alerts/alerts.service.js';
import type { NotificationsService } from './notifications.service.js';

const userOf = (r: FastifyRequest) => {
  if (!r.auth) throw unauthenticated();
  return r.auth;
};

export const notificationsRoutes: FastifyPluginAsyncZod<{
  notifications: NotificationsService;
  alerts: AlertsService;
}> = async (app, { notifications, alerts }) => {
  const tags = ['Notifications et alertes'];

  app.get(
    '/notifications',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Mes notifications (les plus récentes d’abord) et nombre de non lues',
        querystring: notificationListQuerySchema,
        response: {
          200: z.object({
            items: z.array(notificationSchema),
            page: z.number(),
            pageSize: z.number(),
            total: z.number(),
            unread: z.number(),
          }),
          ...errorResponses(400, 401),
        },
      },
    },
    (request) => notifications.list(userOf(request), request.query),
  );

  app.post(
    '/notifications/:id/read',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Marquer une de mes notifications comme lue (404 si elle ne m’est pas destinée)',
        params: uuidParamSchema,
        response: { 200: notificationSchema, ...errorResponses(400, 401, 404) },
      },
    },
    (request) => notifications.markRead(userOf(request), request.params.id),
  );

  app.post(
    '/notifications/read-all',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Marquer toutes mes notifications comme lues',
        response: { 200: z.object({ updated: z.number() }), ...errorResponses(401) },
      },
    },
    (request) => notifications.markAllRead(userOf(request)),
  );

  app.get(
    '/alerts',
    {
      preHandler: [app.authenticate],
      schema: {
        tags,
        summary: 'Alertes calculées à la lecture, filtrées par périmètre (D-021)',
        response: { 200: alertsResponseSchema, ...errorResponses(401) },
      },
    },
    (request) => alerts.compute(userOf(request)),
  );
};
