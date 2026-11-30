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

export interface ExecutableMission extends MissionAccessTarget {
  missionType: { domain: string };
}

/**
 * Exécution sur le terrain (accepter, démarrer, terminer, rédiger le rapport), toujours par
 * l'agent affecté. Une mission de contrôle exige `verification:execute` (D-022) : un agent
 * terrain ne réalise jamais de contre-vérification, même affecté par erreur.
 */
export function canExecuteMission(user: AuthUser, mission: ExecutableMission): boolean {
  if (mission.assignedToId !== user.id) return false;
  if (mission.missionType.domain !== 'CONTROL') return canOnMission(user, 'start', mission);
  const scope = grantedScope(user.permissions, 'verification', 'execute');
  return !!scope && accessibleAgencyIds(user, scope).includes(mission.agencyId);
}

/** 404 si la mission n'est pas lisible ; 403 si elle l'est mais que l'exécution est interdite. */
export function assertExecutionAccess(
  user: AuthUser,
  mission: ExecutableMission | null,
  message = 'Seul l’agent affecté peut exécuter cette mission.',
) {
  if (!mission || !canOnMission(user, 'read', mission))
    throw notFound('Mission introuvable ou hors de votre périmètre.');
  if (!canExecuteMission(user, mission)) throw forbidden(message);
}
