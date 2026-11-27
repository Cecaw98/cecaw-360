// Périmètre d'agence (règle 1) : un rôle seul ne donne jamais accès à toutes les agences.
// Toute lecture ou écriture d'un objet rattaché à une agence passe par ces fonctions.
import type { PermissionScope } from '@cecaw/shared';
import { notFound } from '../lib/errors.js';
import type { AuthUser } from '../types.js';

/**
 * Agences accessibles pour une portée donnée.
 * - AGENCY : les agences du périmètre actif de l'utilisateur ;
 * - OWN    : sa propre agence, si elle est dans son périmètre actif.
 * GLOBAL n'est jamais accepté pour une ressource d'agence.
 */
export function accessibleAgencyIds(user: AuthUser, scope: PermissionScope): string[] {
  if (scope === 'AGENCY') return user.agencyIds;
  if (scope === 'OWN') {
    return user.agencyId && user.agencyIds.includes(user.agencyId) ? [user.agencyId] : [];
  }
  throw new Error('Portée GLOBAL interdite sur une ressource rattachée à une agence.');
}

/** Restreint un filtre `agencyId` demandé au périmètre autorisé (intersection, jamais union). */
export function restrictAgencyFilter(allowed: string[], requested?: string[]): string[] {
  if (!requested || requested.length === 0) return allowed;
  return requested.filter((id) => allowed.includes(id));
}

/** Contrôle objet par objet : hors périmètre => 404 (on ne révèle pas l'existence de l'objet). */
export function assertAgencyAccess(allowed: string[], agencyId: string | null | undefined): void {
  if (!agencyId || !allowed.includes(agencyId)) throw notFound();
}
