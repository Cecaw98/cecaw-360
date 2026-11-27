import { paginationQuerySchema } from '@cecaw/shared';
import { z } from 'zod';

export const agencySchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  address: z.string().nullable(),
  active: z.boolean(),
  region: z.object({ id: z.uuid(), code: z.string(), name: z.string() }),
});

export const zoneSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  agencyId: z.uuid(),
  active: z.boolean(),
});

export const userSummarySchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  active: z.boolean(),
  agencyId: z.uuid().nullable(),
  roles: z.array(z.string()),
});

const csvUuids = z
  .union([z.uuid(), z.array(z.uuid())])
  .optional()
  .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]));

export const zonesQuerySchema = z.object({ agencyId: csvUuids });

export const usersQuerySchema = paginationQuerySchema.extend({
  agencyId: csvUuids,
  role: z.string().optional(),
});

export const listOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number(), pageSize: z.number(), total: z.number() });
