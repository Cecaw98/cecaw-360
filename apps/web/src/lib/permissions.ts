import { type PermissionAction, type PermissionResource, grantedScope } from '@cecaw/shared';

/**
 * Affichage conditionnel UNIQUEMENT (masquer un bouton inutilisable). Les droits sont toujours
 * revérifiés par l'API ; ces fonctions ne protègent rien par elles-mêmes.
 */
export function can(
  permissions: string[],
  resource: PermissionResource,
  action: PermissionAction,
  scope?: 'AGENCY',
) {
  const granted = grantedScope(permissions, resource, action);
  return scope ? granted === scope : granted !== null;
}
