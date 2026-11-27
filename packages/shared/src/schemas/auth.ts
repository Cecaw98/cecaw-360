import { z } from 'zod';
import { ROLE_CODES } from '../enums/index.js';

export const loginRequestSchema = z.object({
  identifier: z
    .string({ error: 'Identifiant requis.' })
    .trim()
    .min(1, 'Identifiant requis.')
    .max(120),
  password: z.string({ error: 'Mot de passe requis.' }).min(1, 'Mot de passe requis.').max(200),
  deviceId: z.string().trim().max(120).optional(),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const agencyRefSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
});

export const currentUserSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  roles: z.array(z.enum(ROLE_CODES)),
  permissions: z.array(z.string()),
  agency: agencyRefSchema.nullable(),
  agencyScope: z.array(agencyRefSchema),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;

export const authSessionSchema = z.object({
  user: currentUserSchema,
  accessTokenExpiresAt: z.iso.datetime(),
  csrfToken: z.string(),
  appMode: z.enum(['DEMO', 'PRODUCTION']),
});
export type AuthSession = z.infer<typeof authSessionSchema>;
