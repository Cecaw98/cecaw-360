// Accès Prisma : toute requête de liste exige un filtre de périmètre d'agence.
import type { Prisma, PrismaClient, RoleCode } from '@cecaw/database';

export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  listAgencies(agencyIds: string[]) {
    return this.prisma.agency.findMany({
      where: { id: { in: agencyIds } },
      include: { region: { select: { id: true, code: true, name: true } } },
      orderBy: { code: 'asc' },
    });
  }

  findAgency(id: string) {
    return this.prisma.agency.findUnique({
      where: { id },
      include: { region: { select: { id: true, code: true, name: true } } },
    });
  }

  listZones(agencyIds: string[]) {
    return this.prisma.zone.findMany({
      where: { agencyId: { in: agencyIds } },
      orderBy: { code: 'asc' },
    });
  }

  async listUsers(agencyIds: string[], page: number, pageSize: number, role?: RoleCode) {
    const where: Prisma.UserWhereInput = {
      agencyId: { in: agencyIds },
      archivedAt: null,
      ...(role ? { roles: { some: { role: { code: role } } } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSummarySelect,
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  findUser(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: userSummarySelect });
  }
}

const userSummarySelect = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  active: true,
  agencyId: true,
  roles: { select: { role: { select: { code: true } } } },
} as const;
