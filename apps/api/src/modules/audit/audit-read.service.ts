// Consultation du journal d'audit (§5.5, D-030) : CONTROLE_AUDIT et ADMIN_IT (`audit:read`).
// Périmètre (règle 1) : un événement rattaché à une agence n'est visible que dans ce périmètre.
// Les événements sans agence (connexions, imports, recherches, administration) ne sont visibles
// que d'un lecteur dont le périmètre couvre TOUTES les agences : ils peuvent concerner n'importe
// laquelle.
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  type AuditEventQuery,
  type AuditEventView,
  type AuditIntegrity,
  grantedScope,
} from '@cecaw/shared';
import { forbidden } from '../../lib/errors.js';
import { accessibleAgencyIds, restrictAgencyFilter } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from './audit.service.js';

export class AuditReadService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private async scope(user: AuthUser) {
    const scope = grantedScope(user.permissions, 'audit', 'read');
    if (!scope) throw forbidden();
    const agencies = accessibleAgencyIds(user, scope);
    const total = await this.prisma.agency.count();
    return { agencies, transverse: agencies.length > 0 && agencies.length === total };
  }

  async list(user: AuthUser, q: AuditEventQuery) {
    const { agencies, transverse } = await this.scope(user);
    const filters: Prisma.AuditEventWhereInput[] = [
      q.agencyId
        ? { agencyId: { in: restrictAgencyFilter(agencies, [q.agencyId]) } }
        : { OR: [{ agencyId: { in: agencies } }, ...(transverse ? [{ agencyId: null }] : [])] },
    ];
    if (q.action) filters.push({ action: q.action });
    if (q.entityType) filters.push({ entityType: q.entityType });
    if (q.entityId) filters.push({ entityId: q.entityId });
    if (q.actorId) filters.push({ actorId: q.actorId });
    if (q.from) filters.push({ createdAt: { gte: new Date(q.from) } });
    if (q.to) filters.push({ createdAt: { lt: new Date(q.to) } });
    const where = { AND: filters };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { sequence: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          actor: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
        },
      }),
      this.prisma.auditEvent.count({ where }),
    ]);
    const agencyNames = new Map(
      (
        await this.prisma.agency.findMany({
          where: { id: { in: rows.map((r) => r.agencyId).filter((a): a is string => !!a) } },
          select: { id: true, name: true },
        })
      ).map((a) => [a.id, a.name]),
    );
    const items: AuditEventView[] = rows.map((r) => ({
      sequence: r.sequence.toString(),
      createdAt: r.createdAt.toISOString(),
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      agency: r.agencyId ? { id: r.agencyId, name: agencyNames.get(r.agencyId) ?? '—' } : null,
      actor: r.actor
        ? {
            id: r.actor.id,
            label: `${r.actor.firstName} ${r.actor.lastName} (${r.actor.employeeCode})`,
          }
        : null,
      reason: r.reason,
      before: r.beforeJson ?? null,
      after: r.afterJson ?? null,
      requestId: r.requestId,
      eventHash: r.eventHash,
    }));
    return { items, page: q.page, pageSize: q.pageSize, total };
  }

  /** Les actions présentes dans le périmètre, pour le filtre de l'écran. */
  async actions(user: AuthUser): Promise<string[]> {
    const { agencies, transverse } = await this.scope(user);
    const rows = await this.prisma.auditEvent.findMany({
      where: { OR: [{ agencyId: { in: agencies } }, ...(transverse ? [{ agencyId: null }] : [])] },
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    });
    return rows.map((r) => r.action);
  }

  /** Recalcul de toute la chaîne d'empreintes (intégrité globale, sans contenu). */
  async integrity(user: AuthUser): Promise<AuditIntegrity> {
    await this.scope(user);
    const broken = await this.audit.verifyChain();
    return {
      checkedAt: new Date().toISOString(),
      valid: broken === null,
      brokenAt: broken ? { sequence: broken.sequence.toString(), reason: broken.reason } : null,
    };
  }
}
