// Règles d'authentification (§5.3, D-008) :
// - comptes nominatifs, mots de passe Argon2id ;
// - verrouillage temporaire après N échecs ;
// - jeton de renouvellement opaque, haché en base, à usage unique (rotation) et révocable ;
//   la réutilisation d'un jeton déjà tourné révoque toute la famille de sessions ;
// - jeton CSRF dérivé de la famille de sessions (HMAC), renvoyé dans le corps, jamais en cookie.
import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from '@cecaw/database/password';
import type { AuthSession, CurrentUser, RoleCode } from '@cecaw/shared';
import type { AppConfig } from '../../config/env.js';
import { AppError, unauthenticated } from '../../lib/errors.js';
import { hmac, randomToken, sha256 } from '../../lib/hash.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthRepository, UserWithAccess } from './auth.repository.js';

export interface RequestMeta {
  requestId: string;
  ipAddress: string | null;
  deviceId: string | null;
}

export interface IssuedSession {
  sessionId: string;
  familyId: string;
  refreshToken: string;
  userId: string;
}

const INVALID_CREDENTIALS = 'Identifiant ou mot de passe incorrect.';

/** Hash factice : égalise le temps de réponse quand l'identifiant est inconnu. */
let dummyHash: Promise<string> | null = null;

function activeScopes(user: UserWithAccess, now: Date) {
  return user.agencyScopes.filter((s) => s.validFrom <= now && (!s.validTo || s.validTo > now));
}

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
  ) {}

  csrfTokenFor(familyId: string): string {
    return hmac(this.config.COOKIE_SECRET, `csrf:${familyId}`);
  }

  async login(identifier: string, password: string, meta: RequestMeta): Promise<IssuedSession> {
    const now = new Date();
    const user = await this.repo.findUserByIdentifier(identifier);

    if (!user) {
      dummyHash ??= hashPassword(randomToken());
      await verifyPassword(await dummyHash, password);
      await this.audit.append({
        actorId: null,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        after: { reason: 'UNKNOWN_IDENTIFIER' },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        deviceId: meta.deviceId,
      });
      throw unauthenticated(INVALID_CREDENTIALS);
    }

    const failure = async (reason: string) => {
      await this.audit.append({
        actorId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        agencyId: user.agencyId,
        after: { reason },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        deviceId: meta.deviceId,
      });
    };

    if (user.lockedUntil && user.lockedUntil > now) {
      await failure('LOCKED');
      throw new AppError(
        'UNAUTHENTICATED',
        'Compte temporairement verrouillé après plusieurs échecs. Réessayez plus tard.',
      );
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid || !user.active) {
      if (!valid) {
        const count = user.failedLoginCount + 1;
        const lock = count >= this.config.LOGIN_MAX_FAILED_ATTEMPTS;
        await this.repo.recordFailedLogin(
          user.id,
          lock ? 0 : count,
          lock ? new Date(now.getTime() + this.config.LOGIN_LOCK_MINUTES * 60_000) : null,
        );
        await failure(lock ? 'BAD_PASSWORD_LOCKED' : 'BAD_PASSWORD');
      } else {
        await failure('INACTIVE');
      }
      throw unauthenticated(INVALID_CREDENTIALS);
    }

    await this.repo.recordSuccessfulLogin(user.id, now);
    const issued = await this.issueSession(user.id, randomUUID(), meta.deviceId, now);
    await this.audit.append({
      actorId: user.id,
      action: 'AUTH_LOGIN_SUCCEEDED',
      entityType: 'User',
      entityId: user.id,
      agencyId: user.agencyId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      deviceId: meta.deviceId,
    });
    return issued;
  }

  private async issueSession(userId: string, familyId: string, deviceId: string | null, now: Date) {
    const refreshToken = randomToken(48);
    const session = await this.repo.createSession({
      userId,
      tokenHash: sha256(refreshToken),
      familyId,
      expiresAt: new Date(now.getTime() + this.config.REFRESH_TTL_SECONDS * 1000),
      deviceId,
    });
    return { sessionId: session.id, familyId, refreshToken, userId };
  }

  async refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedSession> {
    if (!refreshToken) throw unauthenticated('Session expirée. Veuillez vous reconnecter.');
    const now = new Date();
    const session = await this.repo.findSessionByTokenHash(sha256(refreshToken));
    if (!session) throw unauthenticated('Session expirée. Veuillez vous reconnecter.');

    if (session.revokedAt) {
      if (session.revokedReason === 'ROTATED') {
        // Réutilisation d'un jeton déjà tourné : vol probable, toute la famille est révoquée.
        await this.repo.revokeFamily(session.familyId, 'REUSE_DETECTED', now);
        await this.audit.append({
          actorId: session.userId,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          entityType: 'RefreshSession',
          entityId: session.familyId,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          deviceId: meta.deviceId,
        });
      }
      throw unauthenticated('Session révoquée. Veuillez vous reconnecter.');
    }
    if (session.expiresAt <= now)
      throw unauthenticated('Session expirée. Veuillez vous reconnecter.');

    const user = await this.repo.findUserWithAccess(session.userId);
    if (!user || !user.active || user.archivedAt) {
      await this.repo.revokeSession(session.id, 'USER_INACTIVE', now);
      throw unauthenticated('Compte inactif.');
    }

    const nextToken = randomToken(48);
    const next = await this.repo.rotateSession(
      session.id,
      {
        userId: session.userId,
        tokenHash: sha256(nextToken),
        familyId: session.familyId,
        // La durée totale d'une famille ne dépasse pas la journée terrain (D-008) : pas d'extension.
        expiresAt: session.expiresAt,
        deviceId: session.deviceId,
      },
      now,
    );
    return {
      sessionId: next.id,
      familyId: next.familyId,
      refreshToken: nextToken,
      userId: next.userId,
    };
  }

  async logout(user: AuthUser, meta: RequestMeta): Promise<void> {
    const now = new Date();
    await this.repo.revokeFamily(user.familyId, 'LOGOUT', now);
    await this.audit.append({
      actorId: user.id,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: user.id,
      agencyId: user.agencyId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      deviceId: meta.deviceId,
    });
  }

  /**
   * Résout l'utilisateur d'une requête à partir de la session portée par le jeton d'accès.
   * Une session révoquée ou expirée invalide immédiatement le jeton d'accès.
   */
  async resolveAuthUser(userId: string, sessionId: string): Promise<AuthUser | null> {
    const now = new Date();
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.userId !== userId || session.revokedAt || session.expiresAt <= now) {
      return null;
    }
    const user = await this.repo.findUserWithAccess(userId);
    if (!user || !user.active || user.archivedAt) return null;
    const permissions = new Set<string>();
    for (const ur of user.roles)
      for (const rp of ur.role.permissions) permissions.add(rp.permission.code);
    return {
      id: user.id,
      employeeCode: user.employeeCode,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      agencyId: user.agencyId,
      roles: user.roles.map((r) => r.role.code as RoleCode),
      permissions: [...permissions].sort(),
      agencyIds: activeScopes(user, now).map((s) => s.agencyId),
      sessionId: session.id,
      familyId: session.familyId,
    };
  }

  async describeSession(auth: AuthUser, accessTokenExpiresAt: Date): Promise<AuthSession> {
    const user = await this.repo.findUserWithAccess(auth.id);
    if (!user) throw unauthenticated();
    const now = new Date();
    const current: CurrentUser = {
      id: auth.id,
      employeeCode: auth.employeeCode,
      firstName: auth.firstName,
      lastName: auth.lastName,
      email: auth.email,
      roles: auth.roles,
      permissions: auth.permissions,
      agency: user.agency,
      agencyScope: activeScopes(user, now).map((s) => s.agency),
    };
    return {
      user: current,
      accessTokenExpiresAt: accessTokenExpiresAt.toISOString(),
      csrfToken: this.csrfTokenFor(auth.familyId),
      appMode: this.config.APP_MODE,
    };
  }
}
