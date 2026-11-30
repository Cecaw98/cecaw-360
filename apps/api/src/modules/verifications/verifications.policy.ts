// Politique des contre-vérifications (§4.19, §5.2, D-022) : permission ET périmètre d'agence
// ET séparation des tâches (personne ne contrôle son propre rapport).
import type { Prisma } from '@cecaw/database';
import { type PermissionAction, grantedScope } from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';

type Tx = Prisma.TransactionClient;

export function verificationAgencies(user: AuthUser, action: PermissionAction): string[] {
  const scope = grantedScope(user.permissions, 'verification', action);
  return scope ? accessibleAgencyIds(user, scope) : [];
}

export function canOnVerification(
  user: AuthUser,
  action: PermissionAction,
  agencyId: string,
): boolean {
  return verificationAgencies(user, action).includes(agencyId);
}

/** 404 hors périmètre de lecture (on ne révèle pas l'existence) ; 403 si l'action est interdite. */
export function assertVerificationAccess(
  user: AuthUser,
  action: PermissionAction,
  cv: { agencyId: string } | null,
) {
  if (!cv || !canOnVerification(user, 'read', cv.agencyId))
    throw notFound('Contre-vérification introuvable ou hors de votre périmètre.');
  if (action !== 'read' && !canOnVerification(user, action, cv.agencyId)) throw forbidden();
}

/** Personnes exclues du contrôle d'un rapport : son auteur et l'agent de la mission contrôlée. */
export function excludedVerifiers(original: {
  authorId: string;
  mission: { assignedToId: string | null };
}): string[] {
  return [
    original.authorId,
    ...(original.mission.assignedToId ? [original.mission.assignedToId] : []),
  ];
}

/**
 * Contrôleur affectable : actif, détenteur de `verification:execute` sur l'agence, et
 * indépendant du rapport contrôlé (ni son auteur, ni l'agent de la mission d'origine).
 */
export async function assertEligibleVerifier(
  tx: Tx,
  verifierId: string,
  agencyId: string,
  excluded: readonly string[],
) {
  if (excluded.includes(verifierId)) {
    throw new AppError(
      'BUSINESS_RULE',
      'Contre-vérification indépendante : l’auteur du rapport contrôlé ne peut pas la réaliser.',
    );
  }
  const now = new Date();
  const user = await tx.user.findUnique({
    where: { id: verifierId },
    select: {
      active: true,
      archivedAt: true,
      roles: {
        select: {
          role: {
            select: { permissions: { select: { permission: { select: { code: true } } } } },
          },
        },
      },
      agencyScopes: { select: { agencyId: true, validFrom: true, validTo: true } },
    },
  });
  const canVerify = user?.roles.some((r) =>
    r.role.permissions.some((p) => p.permission.code.startsWith('verification:execute:')),
  );
  const inScope = user?.agencyScopes.some(
    (s) => s.agencyId === agencyId && s.validFrom <= now && (!s.validTo || s.validTo > now),
  );
  if (!user || !user.active || user.archivedAt || !canVerify || !inScope) {
    throw new AppError(
      'BUSINESS_RULE',
      'Cette personne ne peut pas réaliser de contre-vérification pour cette agence.',
    );
  }
}
