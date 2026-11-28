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
  constructor(private readonly prisma: PrismaClient) {}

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
    if (scope === 'AGENCY') return { agencyId: { in: agencies } };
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
    if (scope === 'AGENCY') return { agencyId: { in: agencies } };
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
      locations: await this.prisma.location.findMany({
        where: { ownerType: 'CLIENT', ownerId: id, agencyId: client.agencyId, active: true },
        select: locationSelect,
      }),
      recentMissions: await this.recentMissions(user, 'CLIENT', id),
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
      locations: await this.prisma.location.findMany({
        where: { ownerType: 'PROSPECT', ownerId: id, agencyId: p.agencyId, active: true },
        select: locationSelect,
      }),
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
