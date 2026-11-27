// Contrôle de permission au niveau de l'endpoint. Le contrôle objet par objet (périmètre
// d'agence) est ensuite fait par la policy du module, avec la portée accordée ici.
import { type PermissionAction, type PermissionResource, grantedScope } from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import { forbidden, unauthenticated } from '../lib/errors.js';
import type { AccessGrant, AuthUser } from '../types.js';

export function requirePermission(resource: PermissionResource, action: PermissionAction) {
  return async function authorize(request: FastifyRequest): Promise<void> {
    if (!request.auth) throw unauthenticated();
    const scope = grantedScope(request.auth.permissions, resource, action);
    if (!scope) throw forbidden();
    request.access = { scope };
  };
}

/** Accès aux informations validées par les preHandlers (authentifié + permission). */
export function accessOf(request: FastifyRequest): { user: AuthUser; grant: AccessGrant } {
  if (!request.auth || !request.access) throw unauthenticated();
  return { user: request.auth, grant: request.access };
}
