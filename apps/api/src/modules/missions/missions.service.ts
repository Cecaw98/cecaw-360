// Règles métier des missions (§4.3–4.5, D-003, D-010, D-013, D-014).
import type { MissionStatus as DbMissionStatus, Prisma } from '@cecaw/database';
import {
  CALENDAR_CATEGORIES,
  MISSION_TYPES,
  type CalendarCategory,
  type DuplicateWarning,
  type MissionCreateInput,
  type MissionDetail,
  type MissionListQuery,
  type MissionStatus,
  type MissionSummary,
  type MissionTransitionAction,
  type MissionUpdateInput,
  isSupervisionStopOutcome,
  type SupervisionStopRecordInput,
  allowedMissionActions,
  calendarCategory,
  checkMissionTransition,
  doualaDayKey,
  duplicateWindow,
  grantedScope,
  isMissionLate,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import {
  assertEligibleVerifier,
  excludedVerifiers,
} from '../verifications/verifications.policy.js';
import {
  assertExecutionAccess,
  assertMissionAccess,
  canExecuteMission,
  canOnMission,
  missionScopeWhere,
} from './missions.policy.js';
import type {
  MissionDetailRow,
  MissionListRow,
  MissionsRepository,
} from './missions.repository.js';

type Tx = Prisma.TransactionClient;
export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

const EDITABLE: readonly MissionStatus[] = ['DRAFT', 'PLANNED', 'DECLARED', 'ASSIGNED', 'ACCEPTED'];
const LATE_STATUSES: DbMissionStatus[] = [
  'PLANNED',
  'DECLARED',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
];
/**
 * Transitions non proposées comme actions directes : la soumission et la clôture passent par
 * le rapport (POST /reports/:id/submit, /review) ; la planification d'un brouillon n'est pas utilisée.
 */
const NOT_DIRECT_ACTIONS: readonly MissionTransitionAction[] = ['submit_report', 'close', 'plan'];

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const supervisionOutcome = (value: string | null): 'CHECKED' | 'ABSENT' | null => {
  if (isSupervisionStopOutcome(value)) return value;
  throw new AppError('INTERNAL_ERROR', 'Résultat de passage Épargne mobile invalide en base.');
};
const fullName = (u?: { firstName: string; lastName: string; employeeCode: string }) =>
  u ? `${u.firstName} ${u.lastName} (${u.employeeCode})` : 'Utilisateur inconnu';

export class MissionsService {
  constructor(
    private readonly repo: MissionsRepository,
    private readonly audit: AuditService,
  ) {}

  private get prisma() {
    return this.repo.prisma;
  }

  // ------------------------------------------------------------------ lecture

  private listWhere(
    user: AuthUser,
    query: MissionListQuery,
    now = new Date(),
  ): Prisma.MissionWhereInput {
    const scope = missionScopeWhere(user, 'read');
    if (!scope) throw forbidden();
    const filters: Prisma.MissionWhereInput[] = [scope];
    if (query.agencyId) filters.push({ agencyId: { in: query.agencyId } });
    if (query.priority) filters.push({ priority: query.priority });
    if (query.agentId) filters.push({ assignedToId: query.agentId });
    if (query.status) filters.push({ status: { in: query.status } });
    if (query.domain) filters.push({ missionType: { domain: query.domain } });
    if (query.missionTypeId) filters.push({ missionTypeId: query.missionTypeId });
    if (query.from) filters.push({ scheduledStartAt: { gte: new Date(query.from) } });
    if (query.to) filters.push({ scheduledStartAt: { lt: new Date(query.to) } });
    if (query.spontaneous !== undefined) filters.push({ spontaneous: query.spontaneous });
    const lateWhere: Prisma.MissionWhereInput = {
      scheduledEndAt: { lt: now },
      status: { in: LATE_STATUSES },
    };
    if (query.late === true) filters.push(lateWhere);
    if (query.late === false) filters.push({ NOT: lateWhere });
    if (query.q) {
      filters.push({
        OR: [
          { reference: { contains: query.q, mode: 'insensitive' } },
          { title: { contains: query.q, mode: 'insensitive' } },
        ],
      });
    }
    return { AND: filters };
  }
  async boardStats(user: AuthUser, query: MissionListQuery) {
    const now = new Date();
    const where = this.listWhere(user, query, now);
    const [groups, late] = await this.prisma.$transaction([
      this.prisma.mission.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.mission.count({
        where: { AND: [where, { scheduledEndAt: { lt: now }, status: { in: LATE_STATUSES } }] },
      }),
    ]);
    const count = (status: string) => groups.find((g) => g.status === status)?._count._all ?? 0;
    const total = groups.reduce((n, g) => n + g._count._all, 0);
    const denominator = total - count('CANCELLED');
    return {
      total,
      closed: count('CLOSED'),
      working: count('IN_PROGRESS') + count('REPORT_SUBMITTED'),
      late,
      progress: denominator ? Math.round((count('CLOSED') * 100) / denominator) : null,
      counts: groups.map((g) => ({ status: g.status, count: g._count._all })),
    };
  }
  async list(user: AuthUser, query: MissionListQuery) {
    const now = new Date();
    const where = this.listWhere(user, query, now);
    const [field, dir] = query.sort.split(':') as [
      'scheduledStartAt' | 'createdAt',
      'asc' | 'desc',
    ];
    const { items, total } = await this.repo.list(
      where,
      [
        field === 'scheduledStartAt'
          ? { scheduledStartAt: { sort: dir, nulls: 'last' } }
          : { createdAt: dir },
        { reference: 'asc' },
      ],
      (query.page - 1) * query.pageSize,
      query.pageSize,
    );
    return {
      items: await this.presentSummaries(items, now),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async portfolio(user: AuthUser, agencyId: string, collectorCode?: string, q?: string) {
    const scope = grantedScope(user.permissions, 'client', 'read');
    if (!scope || !accessibleAgencyIds(user, scope).includes(agencyId)) throw forbidden();
    const where = {
      agencyId,
      sourceSystem: 'AUXOBANK' as const,
      ...(scope === 'OWN' ? { assignedAgentId: user.id } : {}),
    };
    if (!collectorCode) {
      const rows = await this.prisma.clientReference.findMany({
        where: { ...where, collectorCode: { not: null } },
        distinct: ['collectorCode'],
        orderBy: [{ collectorCode: 'asc' }, { sourceSnapshotAt: 'desc' }],
        select: { collectorCode: true, collectorName: true },
      });
      return rows.map((r) => ({
        id: r.collectorCode!,
        label: r.collectorName ?? r.collectorCode!,
        detail: r.collectorCode!,
      }));
    }
    const rows = await this.prisma.clientReference.findMany({
      where: {
        ...where,
        collectorCode,
        ...(q
          ? {
              OR: [
                { displayName: { contains: q, mode: 'insensitive' as const } },
                { sourceClientId: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      },
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      take: 100,
      select: { id: true, displayName: true, sourceClientId: true },
    });
    return rows.map((r) => ({ id: r.id, label: r.displayName, detail: r.sourceClientId }));
  }

  async recordStop(
    tx: Tx,
    user: AuthUser,
    missionId: string,
    clientId: string,
    input: SupervisionStopRecordInput,
    meta: Meta & { receivedAt: Date },
  ) {
    await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Mission" WHERE id=${missionId}::uuid FOR UPDATE`;
    const mission = await tx.mission.findUnique({
      where: { id: missionId },
      include: { missionType: true },
    });
    assertExecutionAccess(user, mission);
    if (mission!.status !== 'IN_PROGRESS')
      throw new AppError('CONFLICT', 'La mission doit être en cours pour enregistrer un passage.');
    if (mission!.missionType.code !== 'MOBILE_SAVINGS_SUPERVISION')
      throw new AppError('BUSINESS_RULE', 'Cette mission ne comporte pas de grille Épargne mobile.');

    const stop = await tx.supervisionStop.findUnique({
      where: { missionId_clientId: { missionId, clientId } },
      include: { client: { select: { agencyId: true } } },
    });
    if (!stop || stop.client.agencyId !== mission!.agencyId)
      throw notFound('Client ciblé introuvable dans cette mission ou hors de votre périmètre.');
    if (stop.outcome !== null) {
      if (stop.outcome !== input.outcome)
        throw new AppError('CONFLICT', 'Un résultat différent est déjà enregistré pour ce client.');
      return { ok: true as const };
    }

    const recordedAtDevice = new Date(input.recordedAtDevice);
    const syncedAtServer = new Date();
    const changed = await tx.supervisionStop.updateMany({
      where: { missionId, clientId, outcome: null },
      data: {
        outcome: input.outcome,
        visitedAt: recordedAtDevice,
        recordedAtDevice,
        receivedAtServer: meta.receivedAt,
        syncedAtServer,
        offlineFlag: input.offline,
      },
    });
    if (changed.count !== 1)
      throw new AppError('CONFLICT', 'Le résultat de ce passage vient d’être modifié.');
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'SUPERVISION_STOP_RECORDED',
      entityType: 'SupervisionStop',
      entityId: `${missionId}:${clientId}`,
      agencyId: mission!.agencyId,
      after: {
        outcome: input.outcome,
        recordedAtDevice: input.recordedAtDevice,
        offlineFlag: input.offline,
        deviceTimestampInFuture: recordedAtDevice > meta.receivedAt,
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return { ok: true as const };
  }

  async get(user: AuthUser, id: string): Promise<MissionDetail> {
    const row = await this.repo.findDetail(id);
    assertMissionAccess(user, 'read', row);
    return this.presentDetail(user, row!);
  }

  missionTypes() {
    return this.prisma.missionType.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
  }

  async duplicateCheck(
    user: AuthUser,
    input: {
      targetType: string;
      targetId: string;
      scheduledStartAt: string;
      excludeMissionId?: string;
    },
  ): Promise<DuplicateWarning[]> {
    const agencies = this.creationAgencies(user);
    if (agencies.length === 0) throw forbidden();
    return this.duplicates(this.prisma, {
      targetType: input.targetType,
      targetId: input.targetId,
      start: new Date(input.scheduledStartAt),
      excludeId: input.excludeMissionId,
      agencyIds: agencies,
    });
  }

  async calendar(
    user: AuthUser,
    query: { from: string; to: string; agencyId?: string[]; agentId?: string; domain?: string },
  ) {
    const scope = missionScopeWhere(user, 'read');
    if (!scope) throw forbidden();
    const filters: Prisma.MissionWhereInput[] = [
      scope,
      { scheduledStartAt: { gte: new Date(query.from), lt: new Date(query.to) } },
      { status: { not: 'DRAFT' } },
    ];
    if (query.agencyId) filters.push({ agencyId: { in: query.agencyId } });
    if (query.agentId) filters.push({ assignedToId: query.agentId });
    if (query.domain)
      filters.push({
        missionType: { domain: query.domain as Prisma.EnumMissionDomainFilter['equals'] },
      });
    const rows = await this.repo.calendarRows({ AND: filters });
    const now = new Date();
    const days = new Map<string, Record<CalendarCategory, number> & { total: number }>();
    for (const r of rows) {
      const category = calendarCategory(r.status, isMissionLate(r, now));
      if (!category || !r.scheduledStartAt) continue;
      const key = doualaDayKey(r.scheduledStartAt);
      const day =
        days.get(key) ??
        ({ total: 0, ...Object.fromEntries(CALENDAR_CATEGORIES.map((c) => [c, 0])) } as Record<
          CalendarCategory,
          number
        > & {
          total: number;
        });
      day[category] += 1;
      day.total += 1;
      days.set(key, day);
    }
    const totals = {
      total: 0,
      ...Object.fromEntries(CALENDAR_CATEGORIES.map((c) => [c, 0])),
    } as Record<CalendarCategory | 'total', number>;
    for (const d of days.values())
      for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += d[k];
    return {
      from: query.from,
      to: query.to,
      totals,
      days: [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, c]) => ({ date, ...c })),
      refreshedAt: now.toISOString(),
    };
  }

  /** Charge par agent sur une période (écran /agents). */
  async workload(user: AuthUser, query: { from: string; to: string; agencyId?: string[] }) {
    const scope = grantedScope(user.permissions, 'mission', 'read');
    if (scope !== 'AGENCY') throw forbidden();
    let agencies = accessibleAgencyIds(user, 'AGENCY');
    if (query.agencyId) agencies = agencies.filter((a) => query.agencyId!.includes(a));
    const agents = await this.prisma.user.findMany({
      where: {
        agencyId: { in: agencies },
        active: true,
        archivedAt: null,
        roles: { some: { role: { code: { in: ['AGENT_TERRAIN', 'RECOUVREMENT', 'ADMIN_IT'] } } } },
      },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        agency: { select: { id: true, code: true, name: true } },
        roles: { select: { role: { select: { code: true } } } },
      },
      orderBy: { employeeCode: 'asc' },
    });
    const rows = await this.prisma.mission.findMany({
      where: {
        agencyId: { in: agencies },
        assignedToId: { in: agents.map((a) => a.id) },
        scheduledStartAt: { gte: new Date(query.from), lt: new Date(query.to) },
        status: { not: 'DRAFT' },
      },
      select: { assignedToId: true, status: true, scheduledEndAt: true },
    });
    const now = new Date();
    const stats = new Map<string, Record<CalendarCategory | 'total', number>>();
    for (const r of rows) {
      const category = calendarCategory(r.status, isMissionLate(r, now));
      if (!category || !r.assignedToId) continue;
      const s = stats.get(r.assignedToId) ?? {
        total: 0,
        planned: 0,
        done: 0,
        postponed: 0,
        cancelled: 0,
        late: 0,
      };
      s[category] += 1;
      s.total += 1;
      stats.set(r.assignedToId, s);
    }
    return {
      from: query.from,
      to: query.to,
      items: agents.map((a) => ({
        id: a.id,
        employeeCode: a.employeeCode,
        name: `${a.firstName} ${a.lastName}`,
        agency: a.agency!,
        roles: a.roles.map((r) => r.role.code),
        counts: stats.get(a.id) ?? {
          total: 0,
          planned: 0,
          done: 0,
          postponed: 0,
          cancelled: 0,
          late: 0,
        },
      })),
    };
  }

  // ------------------------------------------------------------------ création

  /** Agences dans lesquelles l'utilisateur peut créer (planifier ou déclarer) une mission. */
  private creationAgencies(user: AuthUser): string[] {
    const set = new Set<string>();
    for (const action of ['create', 'create_spontaneous'] as const) {
      const scope = grantedScope(user.permissions, 'mission', action);
      if (scope) for (const a of accessibleAgencyIds(user, scope)) set.add(a);
    }
    return [...set];
  }

  async create(
    tx: Tx,
    user: AuthUser,
    input: MissionCreateInput,
    meta: Meta,
  ): Promise<MissionDetail> {
    const action = input.spontaneous ? 'create_spontaneous' : 'create';
    const scope = grantedScope(user.permissions, 'mission', action);
    if (!scope) {
      throw input.spontaneous
        ? new AppError('FORBIDDEN', 'Votre profil ne permet pas de déclarer une sortie spontanée.')
        : forbidden('Votre profil ne permet pas de planifier une mission.');
    }
    if (!accessibleAgencyIds(user, scope).includes(input.agencyId)) {
      throw forbidden('Vous ne pouvez pas créer de mission pour cette agence.');
    }

    const type = await tx.missionType.findUnique({ where: { id: input.missionTypeId } });
    if (!type || !type.active)
      throw new AppError('BUSINESS_RULE', 'Type de mission inconnu ou inactif.');
    if (input.spontaneous && type.domain === 'CONTROL') {
      throw new AppError(
        'BUSINESS_RULE',
        'Ce type de mission ne peut pas être déclaré spontanément (D-013).',
      );
    }
    if (type.domain === 'CONTROL') {
      throw new AppError(
        'BUSINESS_RULE',
        'Une contre-vérification se crée depuis un rapport soumis (étape 4).',
      );
    }
    const definition = MISSION_TYPES.find((t) => t.code === type.code);
    if (!definition?.targetTypes.includes(input.targetType))
      throw new AppError('BUSINESS_RULE', 'Ce type de cible ne correspond pas au type de mission.');

    let stops: { clientId: string; collectorCode: string; collectorName: string }[] = [];
    if (
      type.code === 'MOBILE_SAVINGS_SUPERVISION' &&
      (!input.spontaneous || input.clientIds || input.collectorCode)
    ) {
      if (!input.collectorCode || !input.clientIds?.includes(input.targetId))
        throw new AppError('BUSINESS_RULE', 'Sélectionnez le collecteur et ses clients.');
      const clientScope = grantedScope(user.permissions, 'client', 'read');
      if (!clientScope || !accessibleAgencyIds(user, clientScope).includes(input.agencyId))
        throw forbidden();
      const clients = await tx.clientReference.findMany({
        where: {
          agencyId: input.agencyId,
          sourceSystem: 'AUXOBANK',
          collectorCode: input.collectorCode,
          id: { in: input.clientIds },
          ...(clientScope === 'OWN' ? { assignedAgentId: user.id } : {}),
        },
        select: { id: true, collectorName: true },
      });
      if (clients.length !== input.clientIds.length)
        throw new AppError(
          'BUSINESS_RULE',
          'La sélection contient un doublon ou un client hors portefeuille.',
        );
      stops = clients.map((c) => ({
        clientId: c.id,
        collectorCode: input.collectorCode!,
        collectorName: c.collectorName ?? input.collectorCode!,
      }));
    } else if (input.collectorCode || input.clientIds)
      throw new AppError('BUSINESS_RULE', 'Portefeuille réservé aux missions Épargne mobile.');
    await this.assertTargetInAgency(tx, input.targetType, input.targetId, input.agencyId);
    if (input.zoneId) {
      const zone = await tx.zone.findUnique({ where: { id: input.zoneId } });
      if (!zone || zone.agencyId !== input.agencyId)
        throw new AppError('BUSINESS_RULE', 'Cette zone n’appartient pas à l’agence.');
    }
    if (input.locationId) {
      const loc = await tx.location.findUnique({ where: { id: input.locationId } });
      if (!loc || loc.agencyId !== input.agencyId || loc.ownerId !== input.targetId) {
        throw new AppError('BUSINESS_RULE', 'Ce lieu n’est pas rattaché à la cible de la mission.');
      }
    }

    const start = new Date(input.scheduledStartAt);
    const now = new Date();
    let status: MissionStatus;
    let assignee: string | null = null;
    if (input.spontaneous) {
      if (input.assignedToId && input.assignedToId !== user.id) {
        throw new AppError('BUSINESS_RULE', 'Une sortie spontanée est affectée à son déclarant.');
      }
      status = 'DECLARED';
      // D-013 : type autorisé => l'agent peut démarrer ; sinon un superviseur affecte.
      assignee = type.spontaneousAllowed ? user.id : null;
    } else {
      if (input.assignedToId) {
        if (
          input.assignedToId !== user.id &&
          !grantedScope(user.permissions, 'mission', 'assign')
        ) {
          throw forbidden('Votre profil ne permet pas d’affecter une mission à un autre agent.');
        }
        await this.assertEligibleAssignee(tx, input.assignedToId, input.agencyId);
        assignee = input.assignedToId;
      }
      status = assignee ? 'ASSIGNED' : 'PLANNED';
    }

    const reference = await this.repo.nextReference(tx, Number(doualaDayKey(start).slice(0, 4)));
    const mission = await tx.mission.create({
      data: {
        reference,
        missionTypeId: type.id,
        supervisionStops: { create: stops },
        title: input.title,
        description: input.description ?? null,
        agencyId: input.agencyId,
        zoneId: input.zoneId ?? null,
        targetType: input.targetType,
        targetId: input.targetId,
        locationId: input.locationId ?? null,
        assignedToId: assignee,
        plannedById: input.spontaneous ? null : user.id,
        createdById: user.id,
        scheduledStartAt: start,
        scheduledEndAt: new Date(input.scheduledEndAt),
        priority: input.priority,
        status,
        spontaneous: input.spontaneous,
        spontaneousReason: input.spontaneous ? (input.spontaneousReason ?? null) : null,
        duplicateJustification: input.duplicateJustification || null,
      },
    });

    const history: Prisma.MissionStatusHistoryCreateManyInput[] = [
      {
        missionId: mission.id,
        fromStatus: null,
        toStatus: input.spontaneous ? 'DECLARED' : 'PLANNED',
        action: input.spontaneous ? 'declare' : 'plan',
        reason: input.spontaneous ? (input.spontaneousReason ?? null) : null,
        changedById: user.id,
        changedAt: now,
      },
    ];
    if (!input.spontaneous && assignee) {
      history.push({
        missionId: mission.id,
        fromStatus: 'PLANNED',
        toStatus: 'ASSIGNED',
        action: 'assign',
        changedById: user.id,
        changedAt: now,
      });
    }
    await tx.missionStatusHistory.createMany({ data: history });
    if (assignee) {
      await tx.missionAssignment.create({
        data: {
          missionId: mission.id,
          agentId: assignee,
          assignedById: user.id,
          assignedAt: now,
          reason: input.spontaneous ? 'Sortie spontanée déclarée par l’agent' : null,
        },
      });
    }
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: input.spontaneous ? 'MISSION_DECLARED' : 'MISSION_CREATED',
      entityType: 'Mission',
      entityId: mission.id,
      agencyId: mission.agencyId,
      after: { reference, status, assignedToId: assignee, missionType: type.code },
      reason: input.spontaneous
        ? (input.spontaneousReason ?? null)
        : (input.duplicateJustification ?? null),
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    const detail = await this.repo.findDetail(mission.id, tx);
    return this.presentDetail(user, detail!, tx);
  }

  private async assertTargetInAgency(
    tx: Tx,
    targetType: string,
    targetId: string,
    agencyId: string,
  ) {
    const target =
      targetType === 'CLIENT'
        ? await tx.clientReference.findUnique({
            where: { id: targetId },
            select: { agencyId: true },
          })
        : await tx.prospect.findUnique({ where: { id: targetId }, select: { agencyId: true } });
    // Même message que la cible soit absente ou d'une autre agence (pas de divulgation).
    if (!target || target.agencyId !== agencyId) {
      throw new AppError('BUSINESS_RULE', 'Cible introuvable dans l’agence de la mission.');
    }
  }

  /** Un agent affectable : actif, autorisé à exécuter des missions, périmètre couvrant l'agence. */
  private async assertEligibleAssignee(tx: Tx, agentId: string, agencyId: string) {
    const now = new Date();
    const agent = await tx.user.findUnique({
      where: { id: agentId },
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
    const canExecute = agent?.roles.some((r) =>
      r.role.permissions.some((p) => p.permission.code.startsWith('mission:start:')),
    );
    const inScope = agent?.agencyScopes.some(
      (s) => s.agencyId === agencyId && s.validFrom <= now && (!s.validTo || s.validTo > now),
    );
    if (!agent || !agent.active || agent.archivedAt || !canExecute || !inScope) {
      throw new AppError(
        'BUSINESS_RULE',
        'Cet agent ne peut pas recevoir de mission de cette agence.',
      );
    }
  }

  // ------------------------------------------------------------------ modifications

  async update(user: AuthUser, id: string, input: MissionUpdateInput, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.mission.findUnique({ where: { id } });
      assertMissionAccess(user, 'update', m);
      if (!EDITABLE.includes(m!.status)) {
        throw new AppError(
          'BUSINESS_RULE',
          'Une mission démarrée, terminée, reportée ou annulée ne se modifie plus ainsi.',
        );
      }
      if (input.zoneId) {
        const zone = await tx.zone.findUnique({ where: { id: input.zoneId } });
        if (!zone || zone.agencyId !== m!.agencyId)
          throw new AppError('BUSINESS_RULE', 'Cette zone n’appartient pas à l’agence.');
      }
      if (input.locationId) {
        const loc = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!loc || loc.agencyId !== m!.agencyId || loc.ownerId !== m!.targetId) {
          throw new AppError(
            'BUSINESS_RULE',
            'Ce lieu n’est pas rattaché à la cible de la mission.',
          );
        }
      }
      const start = input.scheduledStartAt ? new Date(input.scheduledStartAt) : undefined;
      const end = input.scheduledEndAt ? new Date(input.scheduledEndAt) : undefined;
      const effectiveStart = start ?? m!.scheduledStartAt;
      const effectiveEnd = end ?? m!.scheduledEndAt;
      if (effectiveStart && effectiveEnd && effectiveEnd <= effectiveStart) {
        throw new AppError('VALIDATION_ERROR', 'La fin prévue doit être postérieure au début.');
      }
      const updated = await tx.mission.updateMany({
        where: { id, status: m!.status, updatedAt: m!.updatedAt },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
          ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
          ...(start ? { scheduledStartAt: start } : {}),
          ...(end ? { scheduledEndAt: end } : {}),
        },
      });
      if (updated.count === 0)
        throw new AppError('CONFLICT', 'La mission a été modifiée entre-temps. Rechargez la page.');
      if (start && start.getTime() !== m!.scheduledStartAt?.getTime()) {
        await tx.missionStatusHistory.create({
          data: {
            missionId: id,
            fromStatus: m!.status,
            toStatus: m!.status,
            action: 'update_schedule',
            changedById: user.id,
            previousScheduledStartAt: m!.scheduledStartAt,
            newScheduledStartAt: start,
          },
        });
      }
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'MISSION_UPDATED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        before: pick(m!, Object.keys(input)),
        after: input as Prisma.InputJsonValue,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  async assign(
    user: AuthUser,
    id: string,
    input: { agentId: string; reason?: string },
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.repo.findForAccess(id, tx);
      assertMissionAccess(user, 'assign', m);
      const reassign = m!.status === 'ASSIGNED' || m!.status === 'ACCEPTED';
      if (reassign && m!.assignedToId === input.agentId) {
        throw new AppError('CONFLICT', 'La mission est déjà affectée à cet agent.');
      }
      const transition = this.check(m!.status, reassign ? 'reassign' : 'assign', input.reason);
      if (m!.missionType.domain === 'CONTROL') {
        // Contre-vérification : contrôleur habilité et indépendant du rapport contrôlé (§4.19).
        const cv = await tx.counterVerification.findUnique({
          where: { verificationMissionId: id },
          select: {
            originalReport: {
              select: { authorId: true, mission: { select: { assignedToId: true } } },
            },
          },
        });
        if (!cv) throw new AppError('BUSINESS_RULE', 'Contre-vérification introuvable.');
        await assertEligibleVerifier(
          tx,
          input.agentId,
          m!.agencyId,
          excludedVerifiers(cv.originalReport),
        );
      } else {
        await this.assertEligibleAssignee(tx, input.agentId, m!.agencyId);
      }
      const now = new Date();
      await this.applyTransition(tx, m!, transition.to, { assignedToId: input.agentId }, now);
      if (m!.missionType.domain === 'CONTROL') {
        // Le contrôleur de la contre-vérification suit l'affectation de sa mission.
        await tx.counterVerification.updateMany({
          where: { verificationMissionId: id, status: 'DRAFT' },
          data: { supervisorId: input.agentId },
        });
      }
      await tx.missionAssignment.updateMany({
        where: { missionId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.missionAssignment.create({
        data: {
          missionId: id,
          agentId: input.agentId,
          assignedById: user.id,
          assignedAt: now,
          reason: input.reason ?? null,
        },
      });
      await tx.missionStatusHistory.create({
        data: {
          missionId: id,
          fromStatus: m!.status,
          toStatus: transition.to,
          action: transition.action,
          reason: input.reason ?? null,
          changedById: user.id,
          changedAt: now,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: reassign ? 'MISSION_REASSIGNED' : 'MISSION_ASSIGNED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        before: { assignedToId: m!.assignedToId, status: m!.status },
        after: { assignedToId: input.agentId, status: transition.to },
        reason: input.reason ?? null,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  async accept(user: AuthUser, id: string, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.repo.findForAccess(id, tx);
      assertExecutionAccess(user, m, 'Seul l’agent affecté peut accepter la mission.');
      const transition = this.check(m!.status, 'accept');
      const now = new Date();
      await this.applyTransition(tx, m!, transition.to, {}, now);
      await tx.missionStatusHistory.create({
        data: {
          missionId: id,
          fromStatus: m!.status,
          toStatus: transition.to,
          action: 'accept',
          changedById: user.id,
          changedAt: now,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'MISSION_ACCEPTED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  async postpone(
    user: AuthUser,
    id: string,
    input: { reason: string; scheduledStartAt?: string; scheduledEndAt?: string },
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.repo.findForAccess(id, tx);
      assertMissionAccess(user, 'postpone', m);
      const transition = this.check(m!.status, 'postpone', input.reason);
      const now = new Date();
      const start = input.scheduledStartAt ? new Date(input.scheduledStartAt) : null;
      const end = input.scheduledEndAt ? new Date(input.scheduledEndAt) : null;
      await this.applyTransition(
        tx,
        m!,
        transition.to,
        {
          postponedReason: input.reason,
          ...(start ? { scheduledStartAt: start } : {}),
          ...(end ? { scheduledEndAt: end } : {}),
        },
        now,
      );
      await tx.missionStatusHistory.create({
        data: {
          missionId: id,
          fromStatus: m!.status,
          toStatus: transition.to,
          action: 'postpone',
          reason: input.reason,
          changedById: user.id,
          changedAt: now,
          previousScheduledStartAt: start ? m!.scheduledStartAt : null,
          newScheduledStartAt: start,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'MISSION_POSTPONED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        before: { status: m!.status, scheduledStartAt: iso(m!.scheduledStartAt) },
        after: {
          status: transition.to,
          scheduledStartAt: start ? start.toISOString() : iso(m!.scheduledStartAt),
        },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  async reschedule(
    user: AuthUser,
    id: string,
    input: { scheduledStartAt: string; scheduledEndAt: string; reason?: string },
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.repo.findForAccess(id, tx);
      assertMissionAccess(user, 'postpone', m);
      const target: MissionStatus = m!.assignedToId ? 'ASSIGNED' : 'PLANNED';
      const transition = this.check(m!.status, 'reschedule', input.reason, target);
      const now = new Date();
      const start = new Date(input.scheduledStartAt);
      await this.applyTransition(
        tx,
        m!,
        transition.to,
        { scheduledStartAt: start, scheduledEndAt: new Date(input.scheduledEndAt) },
        now,
      );
      await tx.missionStatusHistory.create({
        data: {
          missionId: id,
          fromStatus: m!.status,
          toStatus: transition.to,
          action: 'reschedule',
          reason: input.reason ?? null,
          changedById: user.id,
          changedAt: now,
          previousScheduledStartAt: m!.scheduledStartAt,
          newScheduledStartAt: start,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'MISSION_RESCHEDULED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        before: { status: m!.status, scheduledStartAt: iso(m!.scheduledStartAt) },
        after: { status: transition.to, scheduledStartAt: start.toISOString() },
        reason: input.reason ?? null,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  async cancel(user: AuthUser, id: string, input: { reason: string }, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.repo.findForAccess(id, tx);
      assertMissionAccess(user, 'cancel', m);
      const transition = this.check(m!.status, 'cancel', input.reason);
      const now = new Date();
      await this.applyTransition(tx, m!, transition.to, { cancellationReason: input.reason }, now);
      await tx.missionAssignment.updateMany({
        where: { missionId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.missionStatusHistory.create({
        data: {
          missionId: id,
          fromStatus: m!.status,
          toStatus: 'CANCELLED',
          action: 'cancel',
          reason: input.reason,
          changedById: user.id,
          changedAt: now,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'MISSION_CANCELLED',
        entityType: 'Mission',
        entityId: id,
        agencyId: m!.agencyId,
        before: { status: m!.status },
        after: { status: 'CANCELLED' },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.presentDetail(user, (await this.repo.findDetail(id, tx))!, tx);
    });
  }

  private check(
    from: MissionStatus,
    action: MissionTransitionAction,
    reason?: string | null,
    to?: MissionStatus,
  ) {
    const result = checkMissionTransition({
      from,
      action,
      ...(to ? { to } : {}),
      reason: reason ?? null,
    });
    if (!result.ok) {
      throw new AppError(
        result.code === 'ILLEGAL_TRANSITION' ? 'ILLEGAL_TRANSITION' : 'VALIDATION_ERROR',
        result.message,
      );
    }
    return result.transition;
  }

  /** Mise à jour conditionnée au statut lu : une transition concurrente provoque un 409. */
  private async applyTransition(
    tx: Tx,
    m: { id: string; status: MissionStatus },
    to: MissionStatus,
    data: Prisma.MissionUpdateManyMutationInput,
    _now: Date,
  ) {
    const res = await tx.mission.updateMany({
      where: { id: m.id, status: m.status },
      data: { ...data, status: to },
    });
    if (res.count === 0)
      throw new AppError(
        'CONFLICT',
        'La mission a changé de statut entre-temps. Rechargez la page.',
      );
  }

  // ------------------------------------------------------------------ présentation

  private async duplicates(
    db: Tx | typeof this.prisma,
    input: {
      targetType: string;
      targetId: string;
      start: Date;
      excludeId?: string;
      agencyIds: string[];
    },
  ): Promise<DuplicateWarning[]> {
    const windowDays = await thresholdValue(this.prisma, 'DUPLICATE_WINDOW_DAYS');
    const { from, to } = duplicateWindow(input.start, windowDays);
    const rows = await this.repo.findDuplicates({ ...input, from, to }, db);
    const users = new Map(
      (
        await this.repo.usersByIds(
          rows.flatMap((r) => (r.assignedToId ? [r.assignedToId] : [])),
          db,
        )
      ).map((u) => [u.id, u]),
    );
    return rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      title: r.title,
      status: r.status,
      scheduledStartAt: iso(r.scheduledStartAt),
      assignedTo: r.assignedToId ? fullName(users.get(r.assignedToId)) : null,
    }));
  }

  private async presentSummaries(
    rows: MissionListRow[],
    now: Date,
    db: Tx | typeof this.prisma = this.prisma,
  ): Promise<MissionSummary[]> {
    const labels = await this.repo.targetLabels(
      rows.map((r) => ({ type: r.targetType, id: r.targetId })),
      db,
    );
    const users = new Map(
      (
        await this.repo.usersByIds(
          rows.flatMap((r) => (r.assignedToId ? [r.assignedToId] : [])),
          db,
        )
      ).map((u) => [u.id, u]),
    );
    return rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      title: r.title,
      status: r.status,
      priority: r.priority,
      late: isMissionLate(r, now),
      spontaneous: r.spontaneous,
      scheduledStartAt: iso(r.scheduledStartAt),
      scheduledEndAt: iso(r.scheduledEndAt),
      missionType: r.missionType,
      agency: r.agency,
      assignedTo: r.assignedToId ? (users.get(r.assignedToId) ?? null) : null,
      target: {
        type: r.targetType,
        id: r.targetId,
        label: labels.get(r.targetId) ?? 'Cible introuvable',
      },
    }));
  }

  private async presentDetail(
    user: AuthUser,
    row: MissionDetailRow,
    db: Tx | typeof this.prisma = this.prisma,
  ): Promise<MissionDetail> {
    const now = new Date();
    const [summary] = await this.presentSummaries([row], now, db);
    const users = new Map(
      (
        await this.repo.usersByIds(
          [
            ...row.assignments.flatMap((a) => [a.agentId, a.assignedById]),
            ...row.statusHistory.map((h) => h.changedById),
          ],
          db,
        )
      ).map((u) => [u.id, u]),
    );
    const duplicateWarnings =
      row.scheduledStartAt && (row.targetType === 'CLIENT' || row.targetType === 'PROSPECT')
        ? await this.duplicates(db, {
            targetType: row.targetType,
            targetId: row.targetId,
            start: row.scheduledStartAt,
            excludeId: row.id,
            agencyIds: [row.agencyId],
          })
        : [];
    return {
      ...summary!,
      supervisionStops:
        row.missionType.code === 'MOBILE_SAVINGS_SUPERVISION'
          ? (
              await db.supervisionStop.findMany({
                where: { missionId: row.id },
                include: { client: { select: { displayName: true } } },
                orderBy: { client: { displayName: 'asc' } },
              })
            ).map((s) => ({
              clientId: s.clientId,
              name: s.client.displayName,
              collectorName: s.collectorName,
              outcome: supervisionOutcome(s.outcome),
              visitedAt: iso(s.visitedAt),
            }))
          : undefined,
      description: row.description,
      zone: row.zone,
      spontaneousReason: row.spontaneousReason,
      cancellationReason: row.cancellationReason,
      postponedReason: row.postponedReason,
      duplicateJustification: row.duplicateJustification,
      startedAt: iso(row.startedAt),
      completedAt: iso(row.completedAt),
      closedAt: iso(row.closedAt),
      createdAt: row.createdAt.toISOString(),
      missionTypeRules: {
        requiresGps: row.missionType.requiresGps,
        requiresPhoto: row.missionType.requiresPhoto,
        requiresSupervisorReview: row.missionType.requiresSupervisorReview,
        spontaneousAllowed: row.missionType.spontaneousAllowed,
      },
      allowedActions: this.allowedActions(user, row),
      assignments: row.assignments.map((a) => ({
        id: a.id,
        agent: fullName(users.get(a.agentId)),
        assignedBy: fullName(users.get(a.assignedById)),
        assignedAt: a.assignedAt.toISOString(),
        revokedAt: iso(a.revokedAt),
        reason: a.reason,
      })),
      statusHistory: row.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        action: h.action,
        reason: h.reason,
        changedBy: fullName(users.get(h.changedById)),
        changedAt: h.changedAt.toISOString(),
        previousScheduledStartAt: iso(h.previousScheduledStartAt),
        newScheduledStartAt: iso(h.newScheduledStartAt),
      })),
      duplicateWarnings,
      counterVerification:
        row.missionType.domain === 'CONTROL' ? await this.controlContext(row.id, db) : null,
    };
  }

  /** Cible et formulaire contrôlés, sans le constat initial (indépendance du contrôle, §4.19). */
  private async controlContext(missionId: string, db: Tx | typeof this.prisma) {
    const cv = await db.counterVerification.findUnique({
      where: { verificationMissionId: missionId },
      select: {
        id: true,
        originalMission: {
          select: {
            reference: true,
            targetType: true,
            targetId: true,
            missionType: { select: { name: true } },
          },
        },
        originalReport: { select: { formVersion: true, formTemplate: { select: { code: true } } } },
      },
    });
    if (!cv) return null;
    const o = cv.originalMission;
    const labels = await this.repo.targetLabels([{ type: o.targetType, id: o.targetId }], db);
    return {
      verificationId: cv.id,
      originalMissionReference: o.reference,
      originalMissionType: o.missionType.name,
      controlledTarget: {
        type: o.targetType,
        id: o.targetId,
        label: labels.get(o.targetId) ?? 'Cible introuvable',
      },
      controlledForm: {
        code: cv.originalReport.formTemplate.code,
        version: cv.originalReport.formVersion,
      },
    };
  }

  /** Actions proposées à l'utilisateur : workflow ∩ permissions (le serveur revérifie toujours). */
  private allowedActions(user: AuthUser, m: MissionDetailRow): string[] {
    const actions: string[] = [];
    for (const a of allowedMissionActions(m.status)) {
      if (NOT_DIRECT_ACTIONS.includes(a)) continue;
      const ok =
        a === 'assign' || a === 'reassign'
          ? canOnMission(user, 'assign', m)
          : a === 'accept'
            ? canExecuteMission(user, m)
            : a === 'start'
              ? canExecuteMission(user, m) &&
                (m.status !== 'DECLARED' || m.missionType.spontaneousAllowed)
              : a === 'postpone' || a === 'reschedule'
                ? canOnMission(user, 'postpone', m)
                : a === 'cancel'
                  ? canOnMission(user, 'cancel', m)
                  : false;
      if (ok) actions.push(a);
    }
    if (EDITABLE.includes(m.status) && canOnMission(user, 'update', m)) actions.push('update');
    return actions;
  }
}

function pick(obj: object, keys: string[]): Prisma.InputJsonValue {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = (obj as Record<string, unknown>)[k];
    out[k] = v instanceof Date ? v.toISOString() : (v ?? null);
  }
  return out as Prisma.InputJsonValue;
}
