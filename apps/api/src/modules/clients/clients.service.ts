import type { PortfolioQuery } from '@cecaw/shared';
import type { AuditService } from '../audit/audit.service.js';
// Consultation des clients (extractions de référence) et des prospects, filtrée par périmètre.
// OWN : clients affectés à l'agent ; prospects qui lui sont affectés ou qu'il a créés.
import type { Prisma, PrismaClient } from '@cecaw/database';
import { grantedScope } from '@cecaw/shared';
import { forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import { missionScopeWhere } from '../missions/missions.policy.js';

const locationSelect = {
  id: true,
  locationType: true,
  description: true,
  addressText: true,
  neighborhood: true,
  city: true,
  latitude: true,
  longitude: true,
  accuracyMeters: true,
  verificationStatus: true,
} as const;

export class ClientsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  /**
   * Portée OWN : un agent voit aussi la cible des missions qui lui sont affectées (non annulées),
   * sinon il ne pourrait pas consulter l'adresse de la visite qu'on lui demande de faire.
   * Ce droit suit l'affectation : une mission réaffectée ne donne plus accès à sa cible.
   */
  private async missionTargets(
    user: AuthUser,
    targetType: 'CLIENT' | 'PROSPECT',
    agencies: string[],
  ) {
    const rows = await this.prisma.mission.findMany({
      where: {
        assignedToId: user.id,
        targetType,
        agencyId: { in: agencies },
        status: { not: 'CANCELLED' },
      },
      select: { targetId: true },
      distinct: ['targetId'],
    });
    return rows.map((r) => r.targetId);
  }

  private async clientWhere(user: AuthUser): Promise<Prisma.ClientReferenceWhereInput> {
    const scope = grantedScope(user.permissions, 'client', 'read');
    if (!scope) throw forbidden();
    const agencies = accessibleAgencyIds(user, scope);
    if (scope !== 'OWN') return { agencyId: { in: agencies } };
    return {
      agencyId: { in: agencies },
      OR: [
        { assignedAgentId: user.id },
        { id: { in: await this.missionTargets(user, 'CLIENT', agencies) } },
      ],
    };
  }

  private async prospectWhere(user: AuthUser): Promise<Prisma.ProspectWhereInput> {
    const scope = grantedScope(user.permissions, 'prospect', 'read');
    if (!scope) throw forbidden();
    const agencies = accessibleAgencyIds(user, scope);
    if (scope !== 'OWN') return { agencyId: { in: agencies } };
    return {
      agencyId: { in: agencies },
      OR: [
        { assignedAgentId: user.id },
        { createdById: user.id },
        { id: { in: await this.missionTargets(user, 'PROSPECT', agencies) } },
      ],
    };
  }

  async listClients(
    user: AuthUser,
    q: { page: number; pageSize: number; q?: string; agencyId?: string[] },
  ) {
    const where: Prisma.ClientReferenceWhereInput = {
      AND: [
        await this.clientWhere(user),
        q.agencyId ? { agencyId: { in: q.agencyId } } : {},
        q.q
          ? {
              OR: [
                { displayName: { contains: q.q, mode: 'insensitive' } },
                { sourceClientId: { contains: q.q, mode: 'insensitive' } },
                { phone: { contains: q.q } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.clientReference.findMany({
        where,
        select: {
          id: true,
          sourceSystem: true,
          sourceClientId: true,
          displayName: true,
          clientType: true,
          status: true,
          agency: { select: { id: true, code: true, name: true } },
        },
        orderBy: { displayName: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.clientReference.count({ where }),
    ]);
    return { items, page: q.page, pageSize: q.pageSize, total };
  }

  private async ownerLocations(
    user: AuthUser,
    ownerType: 'CLIENT' | 'PROSPECT',
    ownerId: string,
    agencyId: string,
    assignedAgentId: string | null,
    createdById?: string | null,
  ) {
    const scope = grantedScope(user.permissions, 'location', 'read');
    if (!scope || !accessibleAgencyIds(user, scope).includes(agencyId)) return [];
    if (
      scope === 'OWN' &&
      assignedAgentId !== user.id &&
      createdById !== user.id &&
      !(await this.missionTargets(user, ownerType, [agencyId])).includes(ownerId)
    )
      return [];
    return this.prisma.location.findMany({
      where: { ownerType, ownerId, agencyId, active: true },
      select: locationSelect,
    });
  }

  async getClient(user: AuthUser, id: string) {
    const client = await this.prisma.clientReference.findFirst({
      where: { AND: [{ id }, await this.clientWhere(user)] },
      include: { agency: { select: { id: true, code: true, name: true } } },
    });
    if (!client) throw notFound('Client introuvable ou hors de votre périmètre.');
    return {
      id: client.id,
      sourceSystem: client.sourceSystem,
      sourceClientId: client.sourceClientId,
      displayName: client.displayName,
      clientType: client.clientType,
      status: client.status,
      phone: client.phone,
      sourceSnapshotAt: client.sourceSnapshotAt?.toISOString() ?? null,
      agency: client.agency,
      locations: await this.ownerLocations(
        user,
        'CLIENT',
        id,
        client.agencyId,
        client.assignedAgentId,
      ),
      recentMissions: await this.recentMissions(user, 'CLIENT', id),
    };
  }

  async clientLoans(
    user: AuthUser,
    id: string,
    q: { page: number; pageSize: number; loanId?: string },
    meta: { requestId: string; ipAddress: string | null },
  ) {
    const client = await this.prisma.clientReference.findFirst({
      where: { AND: [{ id }, await this.clientWhere(user)] },
    });
    if (!client) throw notFound('Client introuvable ou hors de votre périmètre.');
    const scope = grantedScope(user.permissions, 'loan', 'read');
    if (!scope) throw forbidden();
    if (
      scope === 'OWN' &&
      client.assignedAgentId !== user.id &&
      !(await this.missionTargets(user, 'CLIENT', [client.agencyId])).includes(id)
    )
      throw notFound();
    const where = {
      clientId: id,
      ...(q.loanId ? { id: q.loanId } : {}),
      agencyId: { in: accessibleAgencyIds(user, scope) },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.loanReference.findMany({
        where,
        orderBy: [{ snapshotAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          guarantees: {
            include: { declaredBy: { select: { firstName: true, lastName: true } } },
            orderBy: { createdAt: 'asc' },
          },
          guarantors: {
            include: { declaredBy: { select: { firstName: true, lastName: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      this.prisma.loanReference.count({ where }),
    ]);
    const owns =
      client.assignedAgentId === user.id ||
      (await this.missionTargets(user, 'CLIENT', [client.agencyId])).includes(id);
    const refs = grantedScope(user.permissions, 'guarantee', 'read');
    const locScope = grantedScope(user.permissions, 'location', 'read');
    const locations = async (
      ownerType: 'GUARANTEE' | 'GUARANTOR',
      ownerId: string,
      agencyId: string,
    ) =>
      !locScope || (locScope === 'OWN' && !owns)
        ? []
        : this.prisma.location.findMany({
            where: {
              ownerType,
              ownerId,
              agencyId: { in: accessibleAgencyIds(user, locScope) },
              AND: { agencyId },
              active: true,
            },
            select: locationSelect,
          });
    // D-041 : origine visible ; une déclaration terrain n'est jamais présentée comme bancaire.
    const origin = (g: {
      sourceSystem: string;
      recordedAtDevice: Date | null;
      declaredBy: { firstName: string; lastName: string } | null;
    }) =>
      g.sourceSystem === 'CECAW360'
        ? {
            origin: 'FIELD_DECLARED' as const,
            declaredAt: g.recordedAtDevice?.toISOString() ?? null,
            declaredBy: g.declaredBy ? `${g.declaredBy.firstName} ${g.declaredBy.lastName}` : null,
          }
        : { origin: 'IMPORTED' as const, declaredAt: null, declaredBy: null };
    const items = await Promise.all(
      rows.map(async (loan) => ({
        id: loan.id,
        sourceSystem: loan.sourceSystem,
        sourceLoanId: loan.sourceLoanId,
        outstandingBalance: loan.outstandingBalance.toString(),
        loanStatus: loan.loanStatus,
        daysPastDue: loan.daysPastDue,
        snapshotAt: loan.snapshotAt.toISOString(),
        guarantees:
          !refs ||
          (refs === 'OWN' && !owns) ||
          !accessibleAgencyIds(user, refs).includes(loan.agencyId)
            ? []
            : await Promise.all(
                loan.guarantees.map(async (g) => ({
                  id: g.id,
                  reference: g.sourceGuaranteeId,
                  type: g.guaranteeType,
                  description: g.description,
                  addressText: g.addressText,
                  locations: await locations('GUARANTEE', g.id, loan.agencyId),
                  ...origin(g),
                })),
              ),
        guarantors:
          !refs ||
          (refs === 'OWN' && !owns) ||
          !accessibleAgencyIds(user, refs).includes(loan.agencyId)
            ? []
            : await Promise.all(
                loan.guarantors.map(async (g) => ({
                  id: g.id,
                  reference: g.sourceGuarantorId,
                  name: g.name,
                  phone: g.phone,
                  description: g.description,
                  locations: await locations('GUARANTOR', g.id, loan.agencyId),
                  ...origin(g),
                })),
              ),
      })),
    );
    await this.audit.append({
      actorId: user.id,
      action: 'CLIENT_LOANS_READ',
      entityType: 'ClientReference',
      entityId: id,
      agencyId: client.agencyId,
      after: { records: items.length, page: q.page },
      ...meta,
    });
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  private async portfolioWhere(
    user: AuthUser,
    q: PortfolioQuery,
  ): Promise<Prisma.LoanReferenceWhereInput> {
    const scope = grantedScope(user.permissions, 'loan', 'read');
    if (!scope) throw forbidden();
    const agencies = accessibleAgencyIds(user, scope);
    const ownership: Prisma.ClientReferenceWhereInput =
      scope === 'OWN'
        ? {
            OR: [
              { assignedAgentId: user.id },
              { id: { in: await this.missionTargets(user, 'CLIENT', agencies) } },
            ],
          }
        : {};
    return {
      AND: [
        { agencyId: { in: agencies }, client: { AND: [await this.clientWhere(user), ownership] } },
        q.agencyId ? { agencyId: q.agencyId } : {},
        q.status ? { loanStatus: q.status } : {},
        q.late === 'true'
          ? { daysPastDue: { gt: 0 } }
          : q.late === 'false'
            ? { daysPastDue: 0 }
            : {},
        q.q
          ? {
              OR: [
                { sourceLoanId: { contains: q.q, mode: 'insensitive' } },
                {
                  client: {
                    OR: [
                      { displayName: { contains: q.q, mode: 'insensitive' } },
                      { sourceClientId: { contains: q.q, mode: 'insensitive' } },
                      { phone: { contains: q.q } },
                    ],
                  },
                },
              ],
            }
          : {},
      ],
    };
  }
  async portfolio(
    user: AuthUser,
    q: PortfolioQuery,
    meta: { requestId: string; ipAddress: string | null },
  ) {
    const where = await this.portfolioWhere(user, q);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.loanReference.findMany({
        where,
        include: {
          client: { include: { agency: { select: { id: true, code: true, name: true } } } },
        },
        orderBy: [{ daysPastDue: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.loanReference.count({ where }),
    ]);
    const items = rows.map((l) => ({
      id: l.id,
      sourceSystem: l.sourceSystem,
      sourceLoanId: l.sourceLoanId,
      outstandingBalance: l.outstandingBalance.toString(),
      loanStatus: l.loanStatus,
      daysPastDue: l.daysPastDue,
      snapshotAt: l.snapshotAt.toISOString(),
      client: {
        id: l.client.id,
        sourceSystem: l.client.sourceSystem,
        sourceClientId: l.client.sourceClientId,
        displayName: l.client.displayName,
        clientType: l.client.clientType,
        status: l.client.status,
        agency: l.client.agency,
      },
    }));
    await this.audit.append({
      actorId: user.id,
      action: 'PORTFOLIO_READ',
      entityType: 'LoanReference',
      after: { records: items.length, page: q.page },
      ...meta,
    });
    return { items, total, page: q.page, pageSize: q.pageSize };
  }
  async portfolioStats(
    user: AuthUser,
    q: PortfolioQuery,
    meta: { requestId: string; ipAddress: string | null },
  ) {
    const where = await this.portfolioWhere(user, q);
    const [totals, late] = await this.prisma.$transaction([
      this.prisma.loanReference.aggregate({
        where,
        _count: { id: true },
        _sum: { outstandingBalance: true },
        _max: { snapshotAt: true },
      }),
      this.prisma.loanReference.count({ where: { AND: [where, { daysPastDue: { gt: 0 } }] } }),
    ]);
    await this.audit.append({
      actorId: user.id,
      action: 'PORTFOLIO_STATS_READ',
      entityType: 'LoanReference',
      after: { records: totals._count.id },
      ...meta,
    });
    return {
      total: totals._count.id,
      late,
      outstandingBalance: totals._sum.outstandingBalance?.toString() ?? null,
      latestSnapshotAt: totals._max.snapshotAt?.toISOString() ?? null,
    };
  }
  async portfolioDetail(
    user: AuthUser,
    id: string,
    meta: { requestId: string; ipAddress: string | null },
  ) {
    const loan = await this.prisma.loanReference.findFirst({
      where: { AND: [{ id }, await this.portfolioWhere(user, { page: 1, pageSize: 1 })] },
      include: {
        client: { include: { agency: { select: { id: true, code: true, name: true } } } },
      },
    });
    if (!loan) throw notFound('Dossier de crédit introuvable ou hors de votre périmètre.');
    const data = await this.clientLoans(
      user,
      loan.clientId,
      { page: 1, pageSize: 1, loanId: id },
      meta,
    );
    if (!data.items[0]) throw notFound();
    const c = loan.client;
    return {
      ...data.items[0],
      client: {
        id: c.id,
        sourceSystem: c.sourceSystem,
        sourceClientId: c.sourceClientId,
        displayName: c.displayName,
        clientType: c.clientType,
        status: c.status,
        agency: c.agency,
      },
    };
  }

  async listProspects(
    user: AuthUser,
    q: { page: number; pageSize: number; q?: string; agencyId?: string[]; status?: string },
  ) {
    const where: Prisma.ProspectWhereInput = {
      AND: [
        await this.prospectWhere(user),
        q.agencyId ? { agencyId: { in: q.agencyId } } : {},
        q.status ? { status: q.status as Prisma.EnumProspectStatusFilter['equals'] } : {},
        q.q
          ? {
              OR: [
                { lastName: { contains: q.q, mode: 'insensitive' } },
                { firstName: { contains: q.q, mode: 'insensitive' } },
                { businessName: { contains: q.q, mode: 'insensitive' } },
                { reference: { contains: q.q, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.prospect.findMany({
        where,
        select: {
          id: true,
          reference: true,
          firstName: true,
          lastName: true,
          businessName: true,
          activity: true,
          interest: true,
          status: true,
          agency: { select: { id: true, code: true, name: true } },
        },
        orderBy: { reference: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.prospect.count({ where }),
    ]);
    return { items, page: q.page, pageSize: q.pageSize, total };
  }

  async getProspect(user: AuthUser, id: string) {
    const p = await this.prisma.prospect.findFirst({
      where: { AND: [{ id }, await this.prospectWhere(user)] },
      include: { agency: { select: { id: true, code: true, name: true } } },
    });
    if (!p) throw notFound('Prospect introuvable ou hors de votre périmètre.');
    return {
      id: p.id,
      reference: p.reference,
      firstName: p.firstName,
      lastName: p.lastName,
      businessName: p.businessName,
      phone: p.phone,
      activity: p.activity,
      interest: p.interest,
      qualification: p.qualification,
      status: p.status,
      agency: p.agency,
      convertedClientId: p.convertedClientId,
      createdAt: p.createdAt.toISOString(),
      locations: await this.ownerLocations(
        user,
        'PROSPECT',
        id,
        p.agencyId,
        p.assignedAgentId,
        p.createdById,
      ),
      recentMissions: await this.recentMissions(user, 'PROSPECT', id),
    };
  }

  /** Dernières missions sur la cible, limitées aux missions que l'utilisateur peut voir. */
  private async recentMissions(
    user: AuthUser,
    targetType: 'CLIENT' | 'PROSPECT',
    targetId: string,
  ) {
    const scope = missionScopeWhere(user, 'read');
    if (!scope) return [];
    const rows = await this.prisma.mission.findMany({
      where: { AND: [scope, { targetType, targetId }] },
      select: { id: true, reference: true, title: true, status: true, scheduledStartAt: true },
      orderBy: { scheduledStartAt: 'desc' },
      take: 10,
    });
    return rows.map((r) => ({ ...r, scheduledStartAt: r.scheduledStartAt?.toISOString() ?? null }));
  }
}
