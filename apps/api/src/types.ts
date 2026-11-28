import type { PrismaClient } from '@cecaw/database';
import type { PermissionScope, RoleCode } from '@cecaw/shared';
import type { AppConfig } from './config/env.js';
import type { AuditService } from './modules/audit/audit.service.js';

/** Utilisateur authentifié, rechargé depuis la base à chaque requête (session révocable). */
export interface AuthUser {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  agencyId: string | null;
  roles: RoleCode[];
  permissions: string[];
  /** Agences du périmètre ACTIF (UserAgencyScope valides à l'instant de la requête). */
  agencyIds: string[];
  sessionId: string;
  familyId: string;
}

/** Résultat du contrôle de permission : la portée détenue pour l'action demandée. */
export interface AccessGrant {
  scope: PermissionScope;
}

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
    config: AppConfig;
    audit: AuditService;
    authenticate: (request: FastifyRequest) => Promise<void>;
  }
  interface FastifyRequest {
    auth: AuthUser | null;
    access: AccessGrant | null;
  }
  interface FastifyContextConfig {
    /** false : route exemptée du contrôle CSRF (login, refresh). */
    csrf?: boolean;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; sid: string };
    user: { sub: string; sid: string };
  }
}
