// Politique d'accès aux missions : permission ET périmètre d'agence ET propriété (portée OWN).
import type { Prisma } from '@cecaw/database';
import { type PermissionAction, grantedScope } from '@cecaw/shared';
import { forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';

/** Filtre Prisma des missions visibles pour une action donnée. null = aucune permission. */
export function missionScopeWhere(
  user: AuthUser,
  action: PermissionAction,
): Prisma.MissionWhereInput | null {
  const scope = grantedScope(user.permissions, 'mission', action);
  if (!scope) return null;
  const agencies = accessibleAgencyIds(user, scope);
  if (scope === 'AGENCY') return { agencyId: { in: agencies } };
  return {
    agencyId: { in: agencies },
    OR: [{ assignedToId: user.id }, { createdById: user.id }],
  };
}

export interface MissionAccessTarget {
  agencyId: string;
  assignedToId: string | null;
  createdById: string | null;
}

export function canOnMission(
  user: AuthUser,
  action: PermissionAction,
  mission: MissionAccessTarget,
): boolean {
  const scope = grantedScope(user.permissions, 'mission', action);
  if (!scope) return false;
  const agencies = accessibleAgencyIds(user, scope);
  if (!agencies.includes(mission.agencyId)) return false;
  return scope === 'AGENCY' || mission.assignedToId === user.id || mission.createdById === user.id;
}

/**
 * Contrôle objet par objet. Une mission que l'utilisateur ne peut pas lire renvoie 404 ;
 * une mission lisible mais sur laquelle l'action est interdite renvoie 403.
 */
export function assertMissionAccess(
  user: AuthUser,
  action: PermissionAction,
  mission: MissionAccessTarget | null,
) {
  if (!mission || !canOnMission(user, 'read', mission))
    throw notFound('Mission introuvable ou hors de votre périmètre.');
  if (action !== 'read' && !canOnMission(user, action, mission)) throw forbidden();
}
