import { authSessionSchema, loginRequestSchema } from '@cecaw/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../../lib/openapi.js';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

export const authRoutes: FastifyPluginAsyncZod<{ authService: AuthService }> = async (
  app,
  opts,
) => {
  const controller = new AuthController(opts.authService);
  const tags = ['Authentification'];

  app.post(
    '/auth/login',
    {
      config: {
        csrf: false,
        rateLimit: { max: app.config.LOGIN_RATE_LIMIT_PER_MINUTE, timeWindow: '1 minute' },
      },
      schema: {
        tags,
        summary: 'Connexion nominative (pose les cookies de session httpOnly)',
        body: loginRequestSchema,
        response: { 200: authSessionSchema, ...errorResponses(400, 401, 429) },
      },
    },
    controller.login,
  );

  app.post(
    '/auth/refresh',
    {
      // Protégé par le cookie de renouvellement SameSite=Strict restreint à /api/v1/auth.
      config: { csrf: false, rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Renouvelle la session (rotation du jeton de renouvellement)',
        response: { 200: authSessionSchema, ...errorResponses(401) },
      },
    },
    controller.refresh,
  );

  app.post(
    '/auth/logout',
    {
      preHandler: app.authenticate,
      schema: {
        tags,
        summary: 'Déconnexion : révoque toutes les sessions de la famille courante',
        response: { 204: z.null(), ...errorResponses(401, 403) },
      },
    },
    controller.logout,
  );

  app.get(
    '/auth/me',
    {
      preHandler: app.authenticate,
      schema: {
        tags,
        summary: 'Utilisateur courant, périmètre et jeton CSRF',
        response: { 200: authSessionSchema, ...errorResponses(401) },
      },
    },
    controller.me,
  );
};
