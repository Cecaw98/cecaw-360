// Politique des actions de suivi (§4.20, §5.2) : permission ET périmètre d'agence ET propriété
// (portée OWN : actions dont l'utilisateur est responsable ou auteur, dans son agence).
import type { Prisma } from '@cecaw/database';
import { type PermissionAction, grantedScope } from '@cecaw/shared';
import { forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';

export interface ActionAccessTarget {
  agencyId: string;
  assignedToId: string;
  createdById: string;
}

/** Filtre Prisma des actions visibles. null = aucune permission. */
export function actionScopeWhere(
  user: AuthUser,
  action: PermissionAction = 'read',
): Prisma.FollowUpActionWhereInput | null {
  const scope = grantedScope(user.permissions, 'action', action);
  if (!scope) return null;
  const agencies = accessibleAgencyIds(user, scope);
  if (scope === 'AGENCY') return { agencyId: { in: agencies } };
  return {
    agencyId: { in: agencies },
    OR: [{ assignedToId: user.id }, { createdById: user.id }],
  };
}

export function canOnAction(
  user: AuthUser,
  action: PermissionAction,
  a: ActionAccessTarget,
): boolean {
  const scope = grantedScope(user.permissions, 'action', action);
  if (!scope || !accessibleAgencyIds(user, scope).includes(a.agencyId)) return false;
  return scope === 'AGENCY' || a.assignedToId === user.id || a.createdById === user.id;
}

/** Encadrement : portée AGENCY sur l'agence de l'action (réaffecter, replanifier, clôturer, relancer). */
export function isManagerOf(user: AuthUser, a: { agencyId: string }): boolean {
  const scope = grantedScope(user.permissions, 'action', 'update');
  return scope === 'AGENCY' && accessibleAgencyIds(user, scope).includes(a.agencyId);
}

/** Vérification par un tiers : action:verify sur l'agence, jamais le responsable de l'action. */
export function canVerifyAction(user: AuthUser, a: ActionAccessTarget): boolean {
  const scope = grantedScope(user.permissions, 'action', 'verify');
  return (
    !!scope && accessibleAgencyIds(user, scope).includes(a.agencyId) && a.assignedToId !== user.id
  );
}

export function assertActionRead(user: AuthUser, a: ActionAccessTarget | null) {
  if (!a || !canOnAction(user, 'read', a))
    throw notFound('Action introuvable ou hors de votre périmètre.');
}

export function assertActionAllowed(ok: boolean, message?: string) {
  if (!ok) throw forbidden(message);
}
