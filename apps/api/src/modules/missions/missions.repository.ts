// Accès Prisma du module missions. Les requêtes de liste reçoivent toujours un filtre de
// périmètre construit par la policy.
import type { Prisma, PrismaClient } from '@cecaw/database';

type Db = PrismaClient | Prisma.TransactionClient;

export const missionListInclude = {
  missionType: { select: { id: true, code: true, name: true, domain: true } },
  agency: { select: { id: true, code: true, name: true } },
} as const;

export const missionDetailInclude = {
  missionType: true,
  agency: { select: { id: true, code: true, name: true } },
  zone: { select: { id: true, name: true } },
  assignments: { orderBy: { assignedAt: 'asc' } },
  statusHistory: { orderBy: { changedAt: 'asc' } },
} as const;

export type MissionListRow = Prisma.MissionGetPayload<{ include: typeof missionListInclude }>;
export type MissionDetailRow = Prisma.MissionGetPayload<{ include: typeof missionDetailInclude }>;

export class MissionsRepository {
  constructor(readonly prisma: PrismaClient) {}

  findForAccess(id: string, db: Db = this.prisma) {
    return db.mission.findUnique({
      where: { id },
      select: {
        id: true,
        agencyId: true,
        assignedToId: true,
        createdById: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        targetType: true,
        targetId: true,
        missionType: { select: { spontaneousAllowed: true, domain: true } },
      },
    });
  }

  findDetail(id: string, db: Db = this.prisma) {
    return db.mission.findUnique({ where: { id }, include: missionDetailInclude });
  }

  async list(
    where: Prisma.MissionWhereInput,
    orderBy: Prisma.MissionOrderByWithRelationInput[],
    skip: number,
    take: number,
  ) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.mission.findMany({ where, include: missionListInclude, orderBy, skip, take }),
      this.prisma.mission.count({ where }),
    ]);
    return { items, total };
  }

  calendarRows(where: Prisma.MissionWhereInput) {
    return this.prisma.mission.findMany({
      where,
      select: { status: true, scheduledStartAt: true, scheduledEndAt: true },
    });
  }

  usersByIds(ids: string[], db: Db = this.prisma) {
    return db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, employeeCode: true, firstName: true, lastName: true },
    });
  }

  async targetLabels(targets: { type: string; id: string }[], db: Db = this.prisma) {
    const ids = (type: string) => [
      ...new Set(targets.filter((t) => t.type === type).map((t) => t.id)),
    ];
    const [clients, prospects, missions] = await Promise.all([
      db.clientReference.findMany({
        where: { id: { in: ids('CLIENT') } },
        select: { id: true, displayName: true },
      }),
      db.prospect.findMany({
        where: { id: { in: ids('PROSPECT') } },
        select: { id: true, firstName: true, lastName: true, businessName: true },
      }),
      db.mission.findMany({
        where: { id: { in: ids('MISSION') } },
        select: { id: true, reference: true },
      }),
    ]);
    const labels = new Map<string, string>();
    for (const c of clients) labels.set(c.id, c.displayName);
    for (const p of prospects) labels.set(p.id, p.businessName ?? `${p.lastName} ${p.firstName}`);
    for (const m of missions) labels.set(m.id, `Mission ${m.reference}`);
    return labels;
  }

  findDuplicates(
    input: {
      targetType: string;
      targetId: string;
      from: Date;
      to: Date;
      excludeId?: string;
      agencyIds: string[];
    },
    db: Db = this.prisma,
  ) {
    return db.mission.findMany({
      where: {
        targetType: input.targetType as Prisma.MissionWhereInput['targetType'],
        targetId: input.targetId,
        agencyId: { in: input.agencyIds },
        status: { notIn: ['CANCELLED', 'DRAFT'] },
        scheduledStartAt: { gte: input.from, lte: input.to },
        ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      },
      select: {
        id: true,
        reference: true,
        title: true,
        status: true,
        scheduledStartAt: true,
        assignedToId: true,
      },
      orderBy: { scheduledStartAt: 'asc' },
      take: 20,
    });
  }

  async nextReference(db: Db, year: number): Promise<string> {
    const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT nextval('mission_reference_seq') AS n`;
    return `MIS-${year}-${String(rows[0]!.n).padStart(6, '0')}`;
  }
}
