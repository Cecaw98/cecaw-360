import { z } from 'zod';
import { ROLE_CODES } from '../enums/index';
export const roleCodeParamSchema = z.object({ code: z.enum(ROLE_CODES) });
export const rolePermissionsUpdateSchema = z
  .object({
    permissionCodes: z
      .array(z.string().max(100))
      .max(300)
      .refine((v) => new Set(v).size === v.length, 'Permission en double.'),
    expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const roleMatrixSchema = z.object({
  code: z.enum(ROLE_CODES),
  name: z.string(),
  userCount: z.number().int(),
  revision: z.string(),
  editable: z.boolean(),
  permissions: z.array(
    z.object({
      code: z.string(),
      resource: z.string(),
      action: z.string(),
      scope: z.string(),
      granted: z.boolean(),
      /** Fait partie du profil de référence (D-039 : repère, pas une limite). */
      reference: z.boolean(),
    }),
  ),
});
export type RoleMatrix = z.infer<typeof roleMatrixSchema>;
export type RolePermissionsUpdate = z.infer<typeof rolePermissionsUpdateSchema>;
