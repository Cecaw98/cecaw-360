import { agencyCreateSchema } from '@cecaw/shared';
import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest } from 'fastify';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { errorResponses } from '../../lib/openapi.js';
import { agencySchema } from './organizations.schemas.js';
import { IdempotencyService, idempotencyKeyOf } from '../idempotency/idempotency.service.js';
export const organizationAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  const authorize = async (r: FastifyRequest) => {
    if (!r.auth?.permissions.includes('agency:manage:GLOBAL'))
      throw forbidden('La création d’une agence exige l’habilitation globale dédiée.');
  };
  const preHandler = [app.authenticate, authorize];
  const idempotency = new IdempotencyService(app.prisma);
  app.get(
    '/admin/regions',
    {
      preHandler,
      schema: {
        tags: ['Administration'],
        response: {
          200: z.object({
            items: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
          }),
          ...errorResponses(401, 403),
        },
      },
    },
    async () => ({
      items: await app.prisma.region.findMany({
        where: { active: true },
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
    }),
  );
  app.post(
    '/admin/agencies',
    {
      preHandler,
      schema: {
        tags: ['Administration'],
        body: agencyCreateSchema,
        response: { 201: agencySchema, ...errorResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (r, reply) => {
      const user = r.auth!;
      const body = r.body;
      const result = await idempotency.execute(
        {
          userId: user.id,
          key: idempotencyKeyOf(r),
          method: 'POST',
          route: '/admin/agencies',
          payload: body,
        },
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'agency:' + body.code}))`;
          if (await tx.agency.findUnique({ where: { code: body.code } }))
            throw new AppError('CONFLICT', 'Ce code agence existe déjà.');
          if (!(await tx.region.findFirst({ where: { id: body.regionId, active: true } })))
            throw notFound('Région active introuvable.');
          const agency = await tx.agency.create({
            data: {
              code: body.code,
              name: body.name,
              regionId: body.regionId,
              city: body.city || null,
              address: body.address || null,
            },
            include: { region: { select: { id: true, code: true, name: true } } },
          });
          const scope = await tx.userAgencyScope.create({
            data: {
              userId: user.id,
              agencyId: agency.id,
            },
          });
          await app.audit.appendWithin(tx, {
            actorId: user.id,
            action: 'AGENCY_CREATED',
            entityType: 'Agency',
            entityId: agency.id,
            agencyId: agency.id,
            after: { code: agency.code, name: agency.name, regionId: agency.regionId },
            reason: body.reason,
            requestId: r.id,
            ipAddress: r.ip,
          });
          await app.audit.appendWithin(tx, {
            actorId: user.id,
            action: 'USER_SCOPE_GRANTED',
            entityType: 'UserAgencyScope',
            entityId: scope.id,
            agencyId: agency.id,
            after: { userId: user.id, agencyId: agency.id },
            reason: 'Accès à l’agence créée : ' + body.reason,
            requestId: r.id,
            ipAddress: r.ip,
          });
          const view = {
            id: agency.id,
            code: agency.code,
            name: agency.name,
            regionId: agency.regionId,
            address: agency.address,
            city: agency.city,
            active: agency.active,
            region: agency.region,
          };
          return { status: 201, body: view };
        },
      );
      reply.header('cache-control', 'private, no-store');
      reply.code(201);
      return result.body;
    },
  );
};
