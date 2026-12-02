// Administration minimale des utilisateurs et journal d'audit (F-023, §5.3, §5.5, D-030).
import { z } from 'zod';
import { ROLE_CODES, type RoleCode } from '../enums/index';
import { ROLE_PERMISSIONS } from '../permissions/index';

/**
 * Un rôle qui porte une permission de portée OWN (« sa propre agence ») exige une agence de
 * rattachement : sans elle, l'utilisateur ne verrait rien. Règle déduite de la matrice des droits.
 */
export function rolesRequireHomeAgency(roles: readonly RoleCode[]): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].some((p) => p.endsWith(':OWN')));
}

const reason = z
  .string()
  .trim()
  .min(5, 'Motif obligatoire (5 caractères minimum).')
  .max(500, 'Motif limité à 500 caractères.');

const roles = z
  .array(z.enum(ROLE_CODES))
  .min(1, 'Au moins un rôle.')
  .max(3)
  .refine((r) => new Set(r).size === r.length, 'Rôle en double.');

const scope = {
  /** Agence de rattachement ; null pour un profil transverse. */
  agencyId: z.uuid().nullable(),
  /** Agences du périmètre (règle 1 : jamais implicite). */
  scopeAgencyIds: z
    .array(z.uuid())
    .min(1, 'Au moins une agence dans le périmètre.')
    .refine((a) => new Set(a).size === a.length, 'Agence en double.'),
};

const checkScope = (
  v: { agencyId: string | null; scopeAgencyIds: string[] },
  ctx: z.RefinementCtx,
) => {
  if (v.agencyId && !v.scopeAgencyIds.includes(v.agencyId))
    ctx.addIssue({
      code: 'custom',
      path: ['scopeAgencyIds'],
      message: 'Le périmètre doit inclure l’agence de rattachement.',
    });
};

export const userCreateSchema = z
  .object({
    employeeCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,20}$/, 'Matricule : 3 à 20 lettres, chiffres ou tirets.'),
    firstName: z.string().trim().min(1, 'Prénom obligatoire.').max(100),
    lastName: z.string().trim().min(1, 'Nom obligatoire.').max(100),
    email: z.email('Adresse e-mail invalide.').trim().toLowerCase().max(200),
    phone: z.string().trim().max(30).optional(),
    roles,
    ...scope,
  })
  .superRefine(checkScope);
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userRolesUpdateSchema = z.object({ roles, reason });
export type UserRolesUpdateInput = z.infer<typeof userRolesUpdateSchema>;

export const userScopeUpdateSchema = z.object({ ...scope, reason }).superRefine(checkScope);
export type UserScopeUpdateInput = z.infer<typeof userScopeUpdateSchema>;

export const userStatusSchema = z.object({ reason });
export type UserStatusInput = z.infer<typeof userStatusSchema>;

export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const adminUserSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  active: z.boolean(),
  roles: z.array(z.enum(ROLE_CODES)),
  agency: z.object({ id: z.uuid(), code: z.string(), name: z.string() }).nullable(),
  scopeAgencies: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  lastLoginAt: z.string().nullable(),
  lockedUntil: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Faux pour son propre compte : aucune modification de soi-même (D-030). */
  manageable: z.boolean(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const userCreatedSchema = z.object({
  user: adminUserSchema,
  /** Affiché une seule fois à l'administrateur ; jamais stocké en clair ni journalisé. */
  temporaryPassword: z.string(),
});
export type UserCreated = z.infer<typeof userCreatedSchema>;

// ------------------------------------------------------------------ journal d'audit

export const auditEventQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  action: z.string().trim().max(60).optional(),
  entityType: z.string().trim().max(60).optional(),
  entityId: z.string().trim().max(64).optional(),
  actorId: z.uuid().optional(),
  agencyId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type AuditEventQuery = z.infer<typeof auditEventQuerySchema>;

export const auditEventSchema = z.object({
  sequence: z.string(),
  createdAt: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  agency: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  actor: z.object({ id: z.uuid(), label: z.string() }).nullable(),
  reason: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  requestId: z.string().nullable(),
  eventHash: z.string(),
});
export type AuditEventView = z.infer<typeof auditEventSchema>;

export const auditIntegritySchema = z.object({
  checkedAt: z.string(),
  valid: z.boolean(),
  /** Premier maillon incohérent, s'il y en a un. */
  brokenAt: z.object({ sequence: z.string(), reason: z.string() }).nullable(),
});
export type AuditIntegrity = z.infer<typeof auditIntegritySchema>;

export const userProfileUpdateSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.email().trim().toLowerCase().max(200),
    phone: z.string().trim().max(30).nullable(),
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
    reason,
  })
  .strict();
export type UserProfileUpdate = z.infer<typeof userProfileUpdateSchema>;
