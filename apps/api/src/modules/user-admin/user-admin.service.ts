import type { UserProfileUpdate } from '@cecaw/shared';
// Administration minimale des utilisateurs (F-023, §5.3, D-030).
// Garde-fous :
// - périmètre : on ne gère qu'un compte dont TOUT le périmètre (agence de rattachement et agences
//   du périmètre) est inclus dans le sien ; jamais d'élargissement au-delà de ses propres agences ;
// - aucune modification de son propre compte ;
// - aucun administrateur ne pouvant agir sur son propre compte, il reste toujours au moins
//   l'administrateur qui agit : le dernier administrateur actif ne peut pas être désactivé ;
// - chaque changement exige un motif (sauf la création) et est audité ; le périmètre est historisé
//   (validFrom / validTo), jamais effacé ;
// - la désactivation révoque immédiatement toutes les sessions.
import { randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@cecaw/database';
import { hashPassword } from '@cecaw/database/password';
import {
  type AdminUser,
  type RoleCode,
  type UserCreateInput,
  type UserCreated,
  type UserRolesUpdateInput,
  type UserScopeUpdateInput,
  grantedScope,
  rolesRequireHomeAgency,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';

export interface AdminMeta {
  requestId: string;
  ipAddress: string | null;
}

type Tx = Prisma.TransactionClient;

const userInclude = {
  roles: { select: { role: { select: { code: true } } } },
  agency: { select: { id: true, code: true, name: true } },
  agencyScopes: {
    select: {
      validFrom: true,
      validTo: true,
      agency: { select: { id: true, code: true, name: true } },
    },
  },
} as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

const activeScopes = (u: UserRow, now = new Date()) =>
  u.agencyScopes.filter((s) => s.validFrom <= now && (!s.validTo || s.validTo > now));

/** Agences couvertes par un compte : rattachement et périmètre actif. */
const footprint = (u: UserRow) => [
  ...new Set([...(u.agencyId ? [u.agencyId] : []), ...activeScopes(u).map((s) => s.agency.id)]),
];

const businessRule = (message: string, reason: string) =>
  new AppError('BUSINESS_RULE', message, { reason });

export class UserAdminService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private agencies(user: AuthUser, action: 'read' | 'manage'): string[] {
    const scope = grantedScope(user.permissions, 'user', action);
    if (!scope) throw forbidden();
    return accessibleAgencyIds(user, scope);
  }

  private within(target: UserRow, allowed: string[]) {
    const fp = footprint(target);
    return fp.length > 0 && fp.every((a) => allowed.includes(a));
  }

  private view(u: UserRow, actor: AuthUser, canManage: boolean): AdminUser {
    return {
      id: u.id,
      employeeCode: u.employeeCode,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone,
      active: u.active,
      roles: u.roles.map((r) => r.role.code as RoleCode).sort(),
      agency: u.agency,
      scopeAgencies: activeScopes(u)
        .map((s) => s.agency)
        .sort((a, b) => a.code.localeCompare(b.code)),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      lockedUntil: u.lockedUntil?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      manageable: canManage && u.id !== actor.id,
    };
  }

  // ------------------------------------------------------------------ lecture

  /** Comptes dont tout le périmètre est inclus dans celui du lecteur (transverses compris). */
  async list(
    actor: AuthUser,
    q: { page: number; pageSize: number; q?: string; status?: 'ACTIVE' | 'INACTIVE' },
  ) {
    const allowed = this.agencies(actor, 'read');
    const canManage = grantedScope(actor.permissions, 'user', 'manage') !== null;
    const rows = await this.prisma.user.findMany({
      where: {
        archivedAt: null,
        OR: [{ agencyId: { in: allowed } }, { agencyId: null }],
        ...(q.status ? { active: q.status === 'ACTIVE' } : {}),
        ...(q.q
          ? {
              AND: {
                OR: [
                  { employeeCode: { contains: q.q, mode: 'insensitive' } },
                  { lastName: { contains: q.q, mode: 'insensitive' } },
                  { firstName: { contains: q.q, mode: 'insensitive' } },
                  { phone: { contains: q.q } },
                  { email: { contains: q.q, mode: 'insensitive' } },
                  { agency: { name: { contains: q.q, mode: 'insensitive' } } },
                  { roles: { some: { role: { name: { contains: q.q, mode: 'insensitive' } } } } },
                ],
              },
            }
          : {}),
      },
      include: userInclude,
      orderBy: { employeeCode: 'asc' },
    });
    const visible = rows.filter((u) => this.within(u, allowed));
    const start = (q.page - 1) * q.pageSize;
    return {
      items: visible.slice(start, start + q.pageSize).map((u) => this.view(u, actor, canManage)),
      page: q.page,
      pageSize: q.pageSize,
      total: visible.length,
    };
  }

  private async load(
    db: PrismaClient | Tx,
    actor: AuthUser,
    id: string,
    action: 'read' | 'manage',
  ) {
    const allowed = this.agencies(actor, action);
    const u = await db.user.findUnique({ where: { id }, include: userInclude });
    if (!u || u.archivedAt || !this.within(u, allowed))
      throw notFound('Utilisateur introuvable ou hors de votre périmètre.');
    return { u, allowed };
  }

  async get(actor: AuthUser, id: string): Promise<AdminUser> {
    const { u } = await this.load(this.prisma, actor, id, 'read');
    return this.view(u, actor, grantedScope(actor.permissions, 'user', 'manage') !== null);
  }

  // ------------------------------------------------------------------ contrôles

  private assertNotSelf(actor: AuthUser, id: string) {
    if (actor.id === id)
      throw businessRule('Vous ne pouvez pas modifier votre propre compte.', 'SELF_MODIFICATION');
  }

  private async assertScope(
    db: PrismaClient | Tx,
    allowed: string[],
    roles: RoleCode[],
    agencyId: string | null,
    scopeAgencyIds: string[],
  ) {
    const wanted = [...new Set([...(agencyId ? [agencyId] : []), ...scopeAgencyIds])];
    const known = await db.agency.count({ where: { id: { in: wanted } } });
    if (known !== wanted.length) throw businessRule('Agence inconnue.', 'UNKNOWN_AGENCY');
    if (!wanted.every((a) => allowed.includes(a)))
      throw forbidden('Vous ne pouvez pas attribuer une agence hors de votre périmètre.');
    if (!agencyId && rolesRequireHomeAgency(roles))
      throw businessRule(
        'Ce rôle exige une agence de rattachement (droits limités à sa propre agence).',
        'HOME_AGENCY_REQUIRED',
      );
  }

  private async setRoles(tx: Tx, userId: string, roles: RoleCode[], actorId: string) {
    const rows = await tx.role.findMany({ where: { code: { in: roles } }, select: { id: true } });
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({
      data: rows.map((r) => ({ userId, roleId: r.id, assignedById: actorId })),
    });
  }

  // ------------------------------------------------------------------ écritures

  async create(actor: AuthUser, input: UserCreateInput, meta: AdminMeta): Promise<UserCreated> {
    const allowed = this.agencies(actor, 'manage');
    await this.assertScope(this.prisma, allowed, input.roles, input.agencyId, input.scopeAgencyIds);
    const clash = await this.prisma.user.findFirst({
      where: { OR: [{ employeeCode: input.employeeCode }, { email: input.email }] },
      select: { employeeCode: true },
    });
    if (clash)
      throw new AppError(
        'CONFLICT',
        clash.employeeCode === input.employeeCode
          ? 'Ce matricule est déjà utilisé.'
          : 'Cette adresse e-mail est déjà utilisée.',
      );
    // Mot de passe provisoire : remis une fois à l'administrateur, jamais stocké en clair.
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await hashPassword(temporaryPassword);
    const id = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          employeeCode: input.employeeCode,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone || null,
          passwordHash,
          agencyId: input.agencyId,
        },
      });
      await this.setRoles(tx, user.id, input.roles, actor.id);
      await tx.userAgencyScope.createMany({
        data: input.scopeAgencyIds.map((agencyId) => ({ userId: user.id, agencyId })),
      });
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        agencyId: input.agencyId,
        after: {
          employeeCode: input.employeeCode,
          roles: input.roles,
          agencyId: input.agencyId,
          scopeAgencyIds: input.scopeAgencyIds,
        },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return user.id;
    });
    return { user: await this.get(actor, id), temporaryPassword };
  }

  async updateRoles(actor: AuthUser, id: string, input: UserRolesUpdateInput, meta: AdminMeta) {
    this.assertNotSelf(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { u, allowed } = await this.load(tx, actor, id, 'manage');
      const scopeIds = activeScopes(u).map((s) => s.agency.id);
      await this.assertScope(tx, allowed, input.roles, u.agencyId, scopeIds);
      const before = u.roles.map((r) => r.role.code).sort();
      await this.setRoles(tx, id, input.roles, actor.id);
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: 'USER_ROLES_CHANGED',
        entityType: 'User',
        entityId: id,
        agencyId: u.agencyId,
        before: { roles: before },
        after: { roles: [...input.roles].sort() },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
    return this.get(actor, id);
  }

  async updateScope(actor: AuthUser, id: string, input: UserScopeUpdateInput, meta: AdminMeta) {
    this.assertNotSelf(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { u, allowed } = await this.load(tx, actor, id, 'manage');
      const roles = u.roles.map((r) => r.role.code as RoleCode);
      await this.assertScope(tx, allowed, roles, input.agencyId, input.scopeAgencyIds);
      const now = new Date();
      const current = activeScopes(u, now).map((s) => s.agency.id);
      const removed = current.filter((a) => !input.scopeAgencyIds.includes(a));
      const added = input.scopeAgencyIds.filter((a) => !current.includes(a));
      // Historisation : une agence retirée est close (validTo), jamais effacée.
      if (removed.length)
        await tx.userAgencyScope.updateMany({
          where: { userId: id, agencyId: { in: removed }, validTo: null },
          data: { validTo: now },
        });
      if (added.length)
        await tx.userAgencyScope.createMany({
          data: added.map((agencyId) => ({ userId: id, agencyId, validFrom: now })),
        });
      await tx.user.update({ where: { id }, data: { agencyId: input.agencyId } });
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: 'USER_SCOPE_CHANGED',
        entityType: 'User',
        entityId: id,
        agencyId: input.agencyId ?? u.agencyId,
        before: { agencyId: u.agencyId, scopeAgencyIds: [...current].sort() },
        after: { agencyId: input.agencyId, scopeAgencyIds: [...input.scopeAgencyIds].sort() },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
    return this.get(actor, id);
  }

  async setActive(actor: AuthUser, id: string, active: boolean, reason: string, meta: AdminMeta) {
    this.assertNotSelf(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { u } = await this.load(tx, actor, id, 'manage');
      if (u.active === active)
        throw new AppError(
          'ILLEGAL_TRANSITION',
          active ? 'Ce compte est déjà actif.' : 'Ce compte est déjà désactivé.',
        );
      await tx.user.update({
        where: { id },
        // Réactivation : le verrouillage pour tentatives répétées est levé.
        data: active ? { active, failedLoginCount: 0, lockedUntil: null } : { active },
      });
      let revoked = 0;
      if (!active) {
        revoked = (
          await tx.refreshSession.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date(), revokedReason: 'USER_DEACTIVATED' },
          })
        ).count;
      }
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: active ? 'USER_REACTIVATED' : 'USER_DEACTIVATED',
        entityType: 'User',
        entityId: id,
        agencyId: u.agencyId,
        before: { active: u.active },
        after: active ? { active } : { active, sessionsRevoked: revoked },
        reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    });
    return this.get(actor, id);
  }
  async updateProfile(actor: AuthUser, id: string, body: UserProfileUpdate, meta: AdminMeta) {
    this.assertNotSelf(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { u } = await this.load(tx, actor, id, 'manage');
      const conflict = await tx.user.findFirst({
        where: { email: body.email, id: { not: id } },
        select: { id: true },
      });
      if (conflict) throw new AppError('CONFLICT', 'Cette adresse e-mail est déjà utilisée.');
      const { reason, expectedUpdatedAt, ...data } = body;
      const changed = await tx.user.updateMany({
        where: { id, updatedAt: new Date(expectedUpdatedAt) },
        data,
      });
      if (!changed.count)
        throw new AppError('CONFLICT', 'Le compte a été modifié. Rechargez sa fiche.');
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: 'USER_PROFILE_UPDATED',
        entityType: 'User',
        entityId: id,
        agencyId: u.agencyId,
        before: { firstName: u.firstName, lastName: u.lastName, email: u.email, phone: u.phone },
        after: data,
        reason,
        ...meta,
      });
    });
    return this.get(actor, id);
  }
  async resetPassword(actor: AuthUser, id: string, reason: string, meta: AdminMeta) {
    this.assertNotSelf(actor, id);
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await hashPassword(temporaryPassword);
    await this.prisma.$transaction(async (tx) => {
      const { u } = await this.load(tx, actor, id, 'manage');
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      const revoked = await tx.refreshSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'PASSWORD_RESET' },
      });
      await this.audit.appendWithin(tx, {
        actorId: actor.id,
        action: 'USER_PASSWORD_RESET',
        entityType: 'User',
        entityId: id,
        agencyId: u.agencyId,
        after: { sessionsRevoked: revoked.count },
        reason,
        ...meta,
      });
    });
    return { user: await this.get(actor, id), temporaryPassword };
  }
}
