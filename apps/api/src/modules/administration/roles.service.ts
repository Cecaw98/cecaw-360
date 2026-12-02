import type { PrismaClient } from '@cecaw/database';
import {
  ROLE_PERMISSIONS,
  ADMIN_IT_REQUIRED_PERMISSIONS,
  parsePermission,
  type PermissionCode,
  type RoleCode,
  type RolePermissionsUpdate,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { sha256, canonicalJson } from '../../lib/hash.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import type { AdminMeta } from '../user-admin/user-admin.service.js';
export class RolesService {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditService,
  ) {}
  async list(user: AuthUser) {
    const roles = await this.db.role.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { users: true, permissions: true } } },
    });
    return {
      items: roles.map((r) => ({
        code: r.code,
        name: r.name,
        userCount: r._count.users,
        permissionCount: r._count.permissions,
        editable:
          (r.code === 'ADMIN_IT' || !user.roles.includes(r.code)) &&
          user.permissions.includes('role:manage:GLOBAL'),
      })),
    };
  }
  async get(user: AuthUser, code: RoleCode) {
    const role = await this.db.role.findUnique({
      where: { code },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
    });
    if (!role) throw notFound();
    const current = role.permissions.map((p) => p.permission.code).sort();
    // D-039 : tout le catalogue est présenté ; le profil de référence n'est qu'un repère.
    const catalog = await this.db.permission.findMany({ orderBy: { code: 'asc' } });
    const reference = new Set<string>(ROLE_PERMISSIONS[code]);
    return {
      code,
      name: role.name,
      userCount: role._count.users,
      revision: sha256(canonicalJson(current)),
      editable:
        (code === 'ADMIN_IT' || !user.roles.includes(code)) &&
        user.permissions.includes('role:manage:GLOBAL'),
      permissions: catalog.map((p) => ({
        ...parsePermission(p.code as PermissionCode),
        code: p.code,
        granted: current.includes(p.code),
        reference: reference.has(p.code),
      })),
    };
  }
  async update(user: AuthUser, code: RoleCode, body: RolePermissionsUpdate, meta: AdminMeta) {
    if (!user.permissions.includes('role:manage:GLOBAL')) throw forbidden();
    if (code !== 'ADMIN_IT' && user.roles.includes(code))
      throw new AppError(
        'BUSINESS_RULE',
        'Vous ne pouvez pas modifier les permissions d’un rôle que vous portez.',
      );
    if (
      code === 'ADMIN_IT' &&
      ADMIN_IT_REQUIRED_PERMISSIONS.some((p) => !body.permissionCodes.includes(p))
    )
      throw new AppError(
        'BUSINESS_RULE',
        'Les permissions essentielles de gestion des agences, comptes et rôles doivent être conservées pour l’administrateur IT.',
      );
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`role:${code}`}))`;
      const role = await tx.role.findUnique({
        where: { code },
        include: { permissions: { include: { permission: true } } },
      });
      if (!role) throw notFound();
      const before = role.permissions.map((p) => p.permission.code).sort();
      if (sha256(canonicalJson(before)) !== body.expectedRevision)
        throw new AppError('CONFLICT', 'Ce rôle a été modifié. Rechargez sa matrice.');
      const permissions = await tx.permission.findMany({
        where: { code: { in: body.permissionCodes } },
      });
      if (permissions.length !== body.permissionCodes.length)
        throw new AppError(
          'BUSINESS_RULE',
          'Une permission demandée n’existe pas dans le catalogue des habilitations.',
        );
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'ROLE_PERMISSIONS_UPDATED',
        entityType: 'Role',
        entityId: role.id,
        before: { code, permissions: before },
        after: { code, permissions: [...body.permissionCodes].sort() },
        reason: body.reason,
        ...meta,
      });
    });
    return this.get(user, code);
  }
}
