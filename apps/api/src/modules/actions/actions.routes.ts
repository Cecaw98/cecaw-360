// Routes des actions de suivi (§4.20, §8, F-016, F-017). L'API revérifie toujours le périmètre
// d'agence, la propriété (portée OWN) et la séparation des tâches pour la vérification.
import {
  type ActionTransition,
  actionAssigneeSchema,
  actionCommentSchema,
  actionCompleteSchema,
  actionCreateSchema,
  actionDetailSchema,
  actionListQuerySchema,
  actionOptionalCommentSchema,
  actionStartSchema,
  actionSummarySchema,
  actionUpdateSchema,
  uuidParamSchema,
} from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../../lib/openapi.js';
import { requirePermission } from '../../middleware/authorize.js';
import { IDEMPOTENCY_HEADER, type IdempotencyService } from '../idempotency/idempotency.service.js';
import { listOf } from '../organizations/organizations.schemas.js';
import { ActionsController } from './actions.controller.js';
import type { ActionsService } from './actions.service.js';

const tags = ['Actions de suivi'];

const TRANSITIONS: Record<
  ActionTransition,
  { summary: string; body: z.ZodObject; permission: 'update' | 'verify' }
> = {
  start: {
    summary: 'Démarrer l’action (responsable, rejouable hors connexion)',
    body: actionStartSchema,
    permission: 'update',
  },
  complete: {
    summary: 'Déclarer l’action réalisée avec un compte rendu (responsable, hors connexion)',
    body: actionCompleteSchema,
    permission: 'update',
  },
  verify: {
    summary: 'Vérifier une action réalisée (encadrement, jamais le responsable)',
    body: actionOptionalCommentSchema,
    permission: 'verify',
  },
  reopen: {
    summary: 'Rouvrir une action réalisée ou vérifiée (motif obligatoire)',
    body: actionCommentSchema,
    permission: 'verify',
  },
  close: {
    summary: 'Clôturer, après vérification ou sans objet avec motif (encadrement)',
    body: actionCommentSchema,
    permission: 'update',
  },
  remind: {
    summary: 'Relancer le responsable (notification interne)',
    body: actionOptionalCommentSchema,
    permission: 'update',
  },
  escalate: {
    summary: 'Escalader au chef d’agence (motif obligatoire, priorité urgente)',
    body: actionCommentSchema,
    permission: 'update',
  },
};

export const actionsRoutes: FastifyPluginAsyncZod<{
  service: ActionsService;
  idempotency: IdempotencyService;
}> = async (app, { service, idempotency }) => {
  const c = new ActionsController(service, idempotency);
  const auth = (action: 'read' | 'create' | 'update' | 'verify') => [
    app.authenticate,
    requirePermission('action', action),
  ];
  const detail = { 200: actionDetailSchema, ...errorResponses(400, 401, 403, 404, 409, 422) };

  app.get(
    '/actions',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Actions du périmètre (OWN : dont on est responsable ou auteur) ; échues déduites',
        querystring: actionListQuerySchema,
        response: { 200: listOf(actionSummarySchema), ...errorResponses(400, 401, 403) },
      },
    },
    c.list,
  );

  app.get(
    '/actions/assignees',
    {
      preHandler: auth('create'),
      schema: {
        tags,
        summary: 'Responsables possibles pour une agence',
        querystring: z.object({ agencyId: z.uuid() }),
        response: {
          200: z.object({ items: z.array(actionAssigneeSchema) }),
          ...errorResponses(400, 401, 403),
        },
      },
    },
    c.assignees,
  );

  app.post(
    '/actions',
    {
      preHandler: auth('create'),
      schema: {
        tags,
        summary: 'Créer une action consécutive à une mission ou à un écart (F-016)',
        description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire : un rejeu renvoie la même action.`,
        body: actionCreateSchema,
        response: { 201: actionDetailSchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    c.create,
  );

  app.get(
    '/actions/:id',
    {
      preHandler: auth('read'),
      schema: {
        tags,
        summary: 'Action, historique et opérations permises (404 si hors périmètre)',
        params: uuidParamSchema,
        response: { 200: actionDetailSchema, ...errorResponses(400, 401, 403, 404) },
      },
    },
    c.get,
  );

  app.patch(
    '/actions/:id',
    {
      preHandler: auth('update'),
      schema: {
        tags,
        summary: 'Modifier échéance, responsable, priorité ou description (encadrement, motivé)',
        params: uuidParamSchema,
        body: actionUpdateSchema,
        response: detail,
      },
    },
    c.update,
  );

  for (const name of Object.keys(TRANSITIONS) as ActionTransition[]) {
    const t = TRANSITIONS[name];
    app.post(
      `/actions/:id/${name}`,
      {
        preHandler: auth(t.permission),
        schema: {
          tags,
          summary: t.summary,
          description: `En-tête ${IDEMPOTENCY_HEADER} obligatoire.`,
          params: uuidParamSchema,
          body: t.body,
          response: detail,
        },
      },
      c.transition(name),
    );
  }
};
