// Accès Prisma du module auth.
import type { PrismaClient } from '@cecaw/database';

const userWithAccess = {
  roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
  agencyScopes: { include: { agency: { select: { id: true, code: true, name: true } } } },
  agency: { select: { id: true, code: true, name: true } },
} as const;

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /** Recherche par matricule (insensible à la casse) ou adresse e-mail. */
  findUserByIdentifier(identifier: string) {
    return this.prisma.user.findFirst({
      where: {
        archivedAt: null,
        OR: [
          { employeeCode: { equals: identifier, mode: 'insensitive' } },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    });
  }

  findUserWithAccess(userId: string) {
    return this.prisma.user.findUnique({ where: { id: userId }, include: userWithAccess });
  }

  recordFailedLogin(userId: string, failedLoginCount: number, lockedUntil: Date | null) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount, lockedUntil },
    });
  }

  recordSuccessfulLogin(userId: string, at: Date) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: at },
    });
  }

  createSession(data: {
    userId: string;
    tokenHash: string;
    familyId: string;
    expiresAt: Date;
    deviceId: string | null;
  }) {
    return this.prisma.refreshSession.create({ data });
  }

  findSessionById(id: string) {
    return this.prisma.refreshSession.findUnique({ where: { id } });
  }

  findSessionByTokenHash(tokenHash: string) {
    return this.prisma.refreshSession.findUnique({ where: { tokenHash } });
  }

  /** Rotation : révoque l'ancienne session et crée la suivante, atomiquement. */
  rotateSession(
    oldId: string,
    next: {
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
      deviceId: string | null;
    },
    at: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshSession.create({ data: next });
      await tx.refreshSession.update({
        where: { id: oldId },
        data: { revokedAt: at, revokedReason: 'ROTATED', replacedById: created.id, lastUsedAt: at },
      });
      return created;
    });
  }

  revokeSession(id: string, reason: string, at: Date) {
    return this.prisma.refreshSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason },
    });
  }

  revokeFamily(familyId: string, reason: string, at: Date) {
    return this.prisma.refreshSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: at, revokedReason: reason },
    });
  }
}

export type UserWithAccess = NonNullable<Awaited<ReturnType<AuthRepository['findUserWithAccess']>>>;
