import { organizationAdminRoutes } from './modules/organizations/organization-admin.routes.js';
import { administrationRoutes } from './modules/administration/administration.routes.js';
import { AdministrationService } from './modules/administration/administration.service.js';
// Construction de l'application Fastify (utilisée par server.ts et par les tests).
import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { createPrismaClient, type PrismaClient } from '@cecaw/database';
import { API_PREFIX, EVIDENCE_MAX_BYTES, INSTITUTION_NAME, PRODUCT_NAME } from '@cecaw/shared';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppConfig } from './config/env.js';
import { AppError } from './lib/errors.js';
import { AuditService } from './modules/audit/audit.service.js';
import { clientsRoutes } from './modules/clients/clients.routes.js';
import { fieldPositionsRoutes } from './modules/field-positions/field-positions.routes.js';
import { FieldPositionsService } from './modules/field-positions/field-positions.service.js';
import { EvidenceService, EvidenceStorage } from './modules/evidence/evidence.service.js';
import { FieldService } from './modules/field/field.service.js';
import { executionRoutes } from './modules/reports/execution.routes.js';
import { ReportsService } from './modules/reports/reports.service.js';
import { VisitsService } from './modules/reports/visits.service.js';
import { ClientsService } from './modules/clients/clients.service.js';
import { IdempotencyService } from './modules/idempotency/idempotency.service.js';
import { MissionsRepository } from './modules/missions/missions.repository.js';
import { missionsRoutes } from './modules/missions/missions.routes.js';
import { MissionsService } from './modules/missions/missions.service.js';
import { AuthRepository } from './modules/auth/auth.repository.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { actionsRoutes } from './modules/actions/actions.routes.js';
import { ActionsService } from './modules/actions/actions.service.js';
import { AlertsService } from './modules/alerts/alerts.service.js';
import { notificationsRoutes } from './modules/notifications/notifications.routes.js';
import { NotificationsService } from './modules/notifications/notifications.service.js';
import { dashboardsRoutes } from './modules/dashboards/dashboards.routes.js';
import { DashboardsService } from './modules/dashboards/dashboards.service.js';
import { KpisService } from './modules/dashboards/kpis.service.js';
import { KpiPivotService } from './modules/dashboards/kpi-pivot.service.js';
import { exportsRoutes } from './modules/exports/exports.routes.js';
import { ExportsService } from './modules/exports/exports.service.js';
import { recoveryRoutes } from './modules/recovery/recovery.routes.js';
import { RecoveryService } from './modules/recovery/recovery.service.js';
import { verificationsRoutes } from './modules/verifications/verifications.routes.js';
import { VerificationsService } from './modules/verifications/verifications.service.js';
import { OrganizationsRepository } from './modules/organizations/organizations.repository.js';
import { organizationsRoutes } from './modules/organizations/organizations.routes.js';
import { serializeRequestForLog } from './lib/log-serializers.js';
import { AuditReadService } from './modules/audit/audit-read.service.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { userAdminRoutes } from './modules/user-admin/user-admin.routes.js';
import { UserAdminService } from './modules/user-admin/user-admin.service.js';
import { importsRoutes } from './modules/imports/imports.routes.js';
import { ImportsService } from './modules/imports/imports.service.js';
import { searchRoutes } from './modules/search/search.routes.js';
import { SearchService } from './modules/search/search.service.js';
import { OrganizationsService } from './modules/organizations/organizations.service.js';
import authentication, { CSRF_HEADER } from './plugins/authentication.js';
import './types.js';

export interface BuildOptions {
  config: AppConfig;
  prisma?: PrismaClient;
  /** Tests uniquement : désactive la limitation de débit globale. */
  rateLimit?: boolean;
  logger?: boolean;
}

export async function buildApp(options: BuildOptions): Promise<FastifyInstance> {
  const { config } = options;
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: config.LOG_LEVEL,
            // Aucune donnée d'authentification ni personnelle dans les journaux techniques (règle 12).
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                `req.headers["${CSRF_HEADER}"]`,
                'res.headers["set-cookie"]',
                '*.password',
                '*.passwordHash',
              ],
              censor: '[masqué]',
            },
            // Chemin sans chaîne de requête (texte recherché, filtres nominatifs).
            serializers: { req: serializeRequestForLog },
          },
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    },
    trustProxy: false,
    bodyLimit: 1_048_576,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const prisma = options.prisma ?? createPrismaClient(config.DATABASE_URL);
  app.decorate('prisma', prisma);
  app.decorate('config', config);
  if (!options.prisma) app.addHook('onClose', async () => prisma.$disconnect());

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  await app.register(helmet, {
    // L'interface Swagger embarque des scripts en ligne ; l'API ne sert pas d'autres pages HTML.
    contentSecurityPolicy: false,
  });
  await app.register(cors, {
    origin: [config.WEB_ORIGIN, config.MOBILE_ORIGIN],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', CSRF_HEADER, 'idempotency-key', 'x-request-id'],
    exposedHeaders: ['x-request-id', 'content-disposition', 'x-export-rows'],
  });
  await app.register(cookie, { secret: config.COOKIE_SECRET });
  // Photos : une seule par envoi, 5 Mo maximum (D-009) ; au-delà, l'envoi est refusé.
  await app.register(multipart, {
    limits: { fileSize: EVIDENCE_MAX_BYTES, files: 1, fields: 10, parts: 12 },
    throwFileSizeLimit: true,
  });
  // Sans ce plugin (tests uniquement), les limites déclarées par route sont ignorées.
  if (options.rateLimit !== false) {
    await app.register(rateLimit, {
      global: true,
      max: 300,
      timeWindow: '1 minute',
      errorResponseBuilder: () =>
        new AppError('RATE_LIMITED', 'Trop de requêtes. Veuillez patienter avant de réessayer.'),
    });
  }

  await app.register(swagger, {
    openapi: {
      info: {
        title: `${PRODUCT_NAME} — API`,
        description: `API métier du Module 01 (${INSTITUTION_NAME}). Mode : ${config.APP_MODE}.`,
        version: '0.1.0',
      },
      servers: [{ url: `http://${config.API_HOST}:${config.API_PORT}` }],
      components: {
        securitySchemes: {
          sessionCookie: { type: 'apiKey', in: 'cookie', name: 'cecaw_at' },
          csrf: { type: 'apiKey', in: 'header', name: CSRF_HEADER },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  setErrorHandling(app);

  const audit = new AuditService(prisma);
  app.decorate('audit', audit);
  const authService = new AuthService(new AuthRepository(prisma), audit, config);
  await app.register(authentication, { authService });

  await app.register(
    async (api) => {
      api.get(
        '/health',
        {
          schema: {
            tags: ['Exploitation'],
            summary: 'État de l’API et de la base',
            response: {
              200: z.object({
                status: z.enum(['ok', 'degraded']),
                appMode: z.enum(['DEMO', 'PRODUCTION']),
                database: z.enum(['ok', 'unreachable']),
                time: z.iso.datetime(),
              }),
            },
          },
        },
        async () => {
          const database = await prisma.$queryRaw`SELECT 1`.then(
            () => 'ok' as const,
            () => 'unreachable' as const,
          );
          return {
            status: database === 'ok' ? ('ok' as const) : ('degraded' as const),
            appMode: config.APP_MODE,
            database,
            time: new Date().toISOString(),
          };
        },
      );
      await api.register(authRoutes, { authService });
      await api.register(organizationAdminRoutes);
      await api.register(organizationsRoutes, {
        service: new OrganizationsService(new OrganizationsRepository(prisma)),
      });
      const missionsRepository = new MissionsRepository(prisma);
      const missions = new MissionsService(missionsRepository, audit);
      await api.register(missionsRoutes, {
        service: missions,
        idempotency: new IdempotencyService(prisma),
      });
      const verifications = new VerificationsService(prisma, missionsRepository, audit);
      const actions = new ActionsService(prisma, audit);
      const recovery = new RecoveryService(prisma, audit);
      await api.register(recoveryRoutes, {
        service: recovery,
        idempotency: new IdempotencyService(prisma),
      });
      const kpis = new KpisService(prisma, recovery);
      const pivot = new KpiPivotService(prisma, kpis);
      await api.register(dashboardsRoutes, {
        kpis,
        pivot,
        dashboards: new DashboardsService(prisma, kpis, recovery),
      });
      await api.register(exportsRoutes, {
        service: new ExportsService(
          prisma,
          missionsRepository,
          new DashboardsService(prisma, kpis, recovery),
          recovery,
          audit,
          config.APP_MODE === 'DEMO',
          pivot,
        ),
      });
      await api.register(actionsRoutes, {
        service: actions,
        idempotency: new IdempotencyService(prisma),
      });
      await api.register(notificationsRoutes, {
        notifications: new NotificationsService(prisma),
        alerts: new AlertsService(prisma, recovery),
      });
      await api.register(verificationsRoutes, {
        service: verifications,
        idempotency: new IdempotencyService(prisma),
      });
      const clients = new ClientsService(prisma, audit);
      const field = new FieldService(prisma, audit);
      await api.register(clientsRoutes, { service: clients });
      await api.register(fieldPositionsRoutes, {
        service: new FieldPositionsService(prisma, audit),
      });
      await api.register(administrationRoutes, {
        service: new AdministrationService(prisma, audit),
      });
      await api.register(userAdminRoutes, { service: new UserAdminService(prisma, audit) });
      await api.register(auditRoutes, { service: new AuditReadService(prisma, audit) });
      await api.register(importsRoutes, {
        service: new ImportsService(prisma, audit, config.APP_MODE === 'DEMO'),
      });
      await api.register(searchRoutes, {
        service: new SearchService(prisma, missions, clients, field, actions, audit),
      });
      const idempotency = new IdempotencyService(prisma);
      await api.register(executionRoutes, {
        visits: new VisitsService(prisma, audit),
        reports: new ReportsService(prisma, audit, verifications, actions, recovery),
        evidence: new EvidenceService(
          prisma,
          new EvidenceStorage(config.EVIDENCE_STORAGE_DIR),
          audit,
        ),
        field,
        idempotency,
      });
    },
    { prefix: API_PREFIX },
  );

  return app;
}

function setErrorHandling(app: FastifyInstance) {
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      code: 'NOT_FOUND',
      message: 'Ressource introuvable.',
      requestId: request.id,
    });
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    const requestId = request.id;
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        code: error.code,
        message: error.message,
        requestId,
        ...(error.details === undefined ? {} : { details: error.details }),
      });
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Les données envoyées sont invalides.',
        requestId,
        details: error.validation.map((v) => ({
          champ: v.instancePath.replace(/^\//, '').replaceAll('/', '.') || null,
          message: v.message,
        })),
      });
    }
    const status = (error as FastifyError).statusCode;
    if (status === 429) {
      return reply.code(429).send({
        code: 'RATE_LIMITED',
        message: 'Trop de requêtes. Veuillez patienter avant de réessayer.',
        requestId,
      });
    }
    if (status && status >= 400 && status < 500) {
      return reply.code(status).send({
        code: status === 401 ? 'UNAUTHENTICATED' : 'VALIDATION_ERROR',
        message: status === 401 ? 'Authentification requise.' : 'Requête invalide.',
        requestId,
      });
    }
    request.log.error({ err: error }, 'Erreur interne');
    return reply.code(500).send({
      code: 'INTERNAL_ERROR',
      message:
        'Une erreur interne est survenue. Si le problème persiste, communiquez cet identifiant : ' +
        requestId,
      requestId,
    });
  });
}
