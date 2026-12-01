// Actions de suivi (§4.20, F-016, F-017, D-021, D-025).
// - Créées depuis une mission, un écart de contre-vérification, ou automatiquement à la soumission
//   d'un rapport (une seule par rapport) ;
// - cycle de vie de packages/shared (workflows/action.ts) ; « échue » déduite à la lecture ;
// - historique append-only (FollowUpActionEvent), audit des ouvertures et clôtures ;
// - réalisation datée par le terminal (hors connexion) et par le serveur (règle 5).
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  ACTION_TYPE_LABELS,
  type ActionCreateInput,
  type ActionDetail,
  type ActionEventKind,
  type ActionListQuery,
  type ActionSummary,
  type ActionTransition,
  type ActionType,
  type ActionUpdateInput,
  type FormPayload,
  type StoredActionStatus,
  actionFromReport,
  allowedActionTransitions,
  checkActionTransition,
  completedOnTime,
  doualaDayKey,
  effectiveActionStatus,
  grantedScope,
  isActionOverdue,
  needsQualification,
  retainedCompletionTime,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds, restrictAgencyFilter } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import { canOnMission } from '../missions/missions.policy.js';
import { agencyChiefs, notify } from '../notifications/notifications.service.js';
import { canOnVerification } from '../verifications/verifications.policy.js';
import {
  actionScopeWhere,
  assertActionAllowed,
  assertActionRead,
  canOnAction,
  canVerifyAction,
  isManagerOf,
} from './actions.policy.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const OPEN: StoredActionStatus[] = ['OPEN', 'IN_PROGRESS'];

const listInclude = {
  mission: { select: { id: true, reference: true, title: true } },
  client: { select: { displayName: true } },
} as const;
type ActionRow = Prisma.FollowUpActionGetPayload<{ include: typeof listInclude }>;

export class ActionsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  // ----------------------------------------------------------------- création (F-016)

  async create(tx: Tx, user: AuthUser, input: ActionCreateInput, meta: Meta) {
    const scope = grantedScope(user.permissions, 'action', 'create');
    if (!scope) throw forbidden();

    let missionId: string;
    let discrepancyId: string | null = null;
    if (input.discrepancy) {
      const cv = await tx.counterVerification.findUnique({
        where: { id: input.discrepancy.verificationId },
        include: { originalMission: { select: { agencyId: true } } },
      });
      if (!cv || !canOnVerification(user, 'read', cv.originalMission.agencyId))
        throw notFound('Contre-vérification introuvable ou hors de votre périmètre.');
      const d = await tx.verificationDiscrepancy.findUnique({
        where: {
          counterVerificationId_fieldCode: {
            counterVerificationId: cv.id,
            fieldCode: input.discrepancy.fieldCode,
          },
        },
      });
      if (!d || !needsQualification(d.kind))
        throw new AppError('BUSINESS_RULE', 'Cet écart n’appelle pas d’action corrective.');
      if (d.actionId)
        throw new AppError('CONFLICT', 'Une action est déjà ouverte pour cet écart.', {
          actionId: d.actionId,
        });
      missionId = cv.originalMissionId;
      discrepancyId = d.id;
    } else {
      missionId = input.missionId!;
    }
    const mission = await tx.mission.findUnique({
      where: { id: missionId },
      select: {
        id: true,
        agencyId: true,
        assignedToId: true,
        createdById: true,
        targetType: true,
        targetId: true,
      },
    });
    if (!mission || !canOnMission(user, 'read', mission))
      throw notFound('Mission introuvable ou hors de votre périmètre.');
    if (!accessibleAgencyIds(user, scope).includes(mission.agencyId))
      throw forbidden('Vous ne pouvez pas ouvrir d’action pour cette agence.');
    // Portée OWN (agent) : il déclare une action pour lui-même uniquement (§5.2).
    if (scope === 'OWN' && input.assignedToId !== user.id)
      throw forbidden('Votre profil permet de déclarer une action pour vous-même uniquement.');
    await this.assertEligibleAssignee(tx, input.assignedToId, mission.agencyId);
    const dueAt = new Date(input.dueAt);
    if (dueAt.getTime() < Date.now() - 5 * 60_000)
      throw new AppError('BUSINESS_RULE', 'L’échéance d’une nouvelle action doit être future.');

    const action = await this.insert(tx, {
      actorId: user.id,
      agencyId: mission.agencyId,
      missionId: mission.id,
      clientId: mission.targetType === 'CLIENT' ? mission.targetId : null,
      assignedToId: input.assignedToId,
      actionType: input.actionType,
      description: input.description,
      dueAt,
      priority: input.priority,
      sourceReportId: null,
      meta,
      comment: discrepancyId ? 'Action corrective consécutive à une contre-vérification' : null,
    });
    if (discrepancyId) {
      await tx.verificationDiscrepancy.update({
        where: { id: discrepancyId },
        data: { actionId: action.id },
      });
    }
    return this.detail(user, action.id, tx);
  }

  /**
   * Action issue d'un rapport soumis (D-025), appelée DANS la transaction de soumission.
   * Idempotente : une seule action par rapport (contrainte unique sourceReportId).
   */
  async createFromReport(
    tx: Tx,
    input: {
      reportId: string;
      authorId: string;
      mission: { id: string; agencyId: string; targetType: string; targetId: string };
      payload: FormPayload;
      recordedAt: Date;
      meta: Meta;
    },
  ) {
    if (await tx.followUpAction.findUnique({ where: { sourceReportId: input.reportId } })) return;
    const proposal = actionFromReport(
      input.payload,
      input.recordedAt,
      await thresholdValue(this.prisma, 'DEFAULT_ACTION_DUE_DAYS'),
    );
    if (!proposal) return;
    await this.insert(tx, {
      actorId: input.authorId,
      agencyId: input.mission.agencyId,
      missionId: input.mission.id,
      clientId: input.mission.targetType === 'CLIENT' ? input.mission.targetId : null,
      assignedToId: input.authorId,
      actionType: proposal.actionType,
      description: proposal.description,
      dueAt: proposal.dueAt,
      priority: proposal.priority,
      sourceReportId: input.reportId,
      meta: input.meta,
      comment: 'Créée à partir des actions à poursuivre du rapport',
    });
  }

  private async insert(
    tx: Tx,
    a: {
      actorId: string;
      agencyId: string;
      missionId: string | null;
      clientId: string | null;
      assignedToId: string;
      actionType: ActionType;
      description: string;
      dueAt: Date;
      priority: ActionCreateInput['priority'];
      sourceReportId: string | null;
      meta: Meta;
      comment: string | null;
    },
  ) {
    const rows = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('action_reference_seq') AS n`;
    const reference = `ACT-${doualaDayKey(new Date()).slice(0, 4)}-${String(rows[0]!.n).padStart(6, '0')}`;
    const now = new Date();
    const action = await tx.followUpAction.create({
      data: {
        reference,
        missionId: a.missionId,
        agencyId: a.agencyId,
        clientId: a.clientId,
        assignedToId: a.assignedToId,
        actionType: a.actionType,
        description: a.description,
        dueAt: a.dueAt,
        priority: a.priority,
        status: 'OPEN',
        sourceReportId: a.sourceReportId,
        createdById: a.actorId,
      },
    });
    await this.event(tx, action.id, a.actorId, 'CREATED', null, 'OPEN', a.comment, now);
    await notify(tx, [a.assignedToId], a.actorId, {
      type: 'ACTION_ASSIGNED',
      title: 'Nouvelle action à réaliser',
      message: `Action ${reference} (${ACTION_TYPE_LABELS[a.actionType]}), échéance le ${doualaDayKey(a.dueAt).split('-').reverse().join('/')}.`,
      relatedEntityType: 'FollowUpAction',
      relatedEntityId: action.id,
    });
    await this.audit.appendWithin(tx, {
      actorId: a.actorId,
      action: 'ACTION_OPENED',
      entityType: 'FollowUpAction',
      entityId: action.id,
      agencyId: a.agencyId,
      after: {
        reference,
        actionType: a.actionType,
        assignedToId: a.assignedToId,
        dueAt: a.dueAt.toISOString(),
        missionId: a.missionId,
        fromReport: !!a.sourceReportId,
      },
      requestId: a.meta.requestId,
      ipAddress: a.meta.ipAddress,
    });
    return action;
  }

  private event(
    tx: Tx,
    actionId: string,
    actorId: string,
    kind: ActionEventKind,
    from: StoredActionStatus | null,
    to: StoredActionStatus,
    comment: string | null,
    at: Date,
  ) {
    return tx.followUpActionEvent.create({
      data: {
        actionId,
        kind,
        fromStatus: from,
        toStatus: to,
        comment,
        changedById: actorId,
        changedAt: at,
      },
    });
  }

  /** Responsable affectable : actif, périmètre couvrant l'agence, habilité à mettre à jour une action. */
  private async assertEligibleAssignee(tx: Tx, userId: string, agencyId: string) {
    const ok = await this.eligibleWhere(agencyId).then((where) =>
      tx.user.count({ where: { ...where, id: userId } }),
    );
    if (!ok)
      throw new AppError(
        'BUSINESS_RULE',
        'Cette personne ne peut pas être responsable d’une action de cette agence.',
      );
  }

  private async eligibleWhere(agencyId: string): Promise<Prisma.UserWhereInput> {
    const now = new Date();
    return {
      active: true,
      archivedAt: null,
      agencyScopes: {
        some: {
          agencyId,
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
        },
      },
      roles: {
        some: {
          role: {
            permissions: { some: { permission: { code: { startsWith: 'action:update:' } } } },
          },
        },
      },
    };
  }

  /** Responsables possibles pour une agence (sélecteur du web). */
  async assignees(user: AuthUser, agencyId: string) {
    const scope = grantedScope(user.permissions, 'action', 'create');
    if (!scope || !accessibleAgencyIds(user, scope).includes(agencyId)) throw forbidden();
    const users = await this.prisma.user.findMany({
      where: {
        ...(await this.eligibleWhere(agencyId)),
        ...(scope === 'OWN' ? { id: user.id } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        roles: { select: { role: { select: { code: true } } } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return users.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`,
      employeeCode: u.employeeCode,
      roles: u.roles.map((r) => r.role.code),
    }));
  }

  // ----------------------------------------------------------------- suivi (F-017)

  async transition(
    tx: Tx,
    user: AuthUser,
    id: string,
    transition: ActionTransition,
    input: { recordedAtDevice?: string; note?: string; evidenceId?: string; comment?: string },
    meta: Meta,
  ) {
    const receivedAt = new Date();
    const a = await tx.followUpAction.findUnique({ where: { id } });
    assertActionRead(user, a);
    const action = a!;
    const from = action.status as StoredActionStatus;
    const check = checkActionTransition(from, transition);
    if (!check.ok) throw new AppError('ILLEGAL_TRANSITION', check.message);
    const rule = check.rule;

    const isAssignee = action.assignedToId === user.id && canOnAction(user, 'update', action);
    const allowed =
      rule.actor === 'assignee'
        ? isAssignee
        : rule.actor === 'verifier'
          ? canVerifyAction(user, action)
          : rule.actor === 'manager'
            ? isManagerOf(user, action)
            : isAssignee || isManagerOf(user, action);
    assertActionAllowed(
      allowed,
      rule.actor === 'assignee'
        ? 'Seul le responsable de l’action peut faire cette opération.'
        : rule.actor === 'verifier'
          ? 'La vérification est faite par l’encadrement, jamais par le responsable de l’action.'
          : undefined,
    );
    const comment = (transition === 'complete' ? input.note : input.comment)?.trim() || null;
    if (rule.requiresComment && !comment)
      throw new AppError('VALIDATION_ERROR', 'Un motif ou un compte rendu est obligatoire.');

    const data: Prisma.FollowUpActionUncheckedUpdateManyInput = {};
    if (rule.to) data.status = rule.to;
    switch (transition) {
      case 'start':
        data.startedAt = new Date(input.recordedAtDevice!);
        break;
      case 'complete': {
        const device = new Date(input.recordedAtDevice!);
        if (input.evidenceId) {
          const ev = await tx.evidence.findUnique({ where: { id: input.evidenceId } });
          if (!ev || ev.uploadedById !== user.id)
            throw new AppError('BUSINESS_RULE', 'Justificatif introuvable.');
          data.completionEvidenceId = ev.id;
        }
        data.completedAtDevice = device;
        data.completedReceivedAt = receivedAt;
        data.completedAt = retainedCompletionTime(device, receivedAt);
        data.completionNote = comment;
        break;
      }
      case 'verify':
        data.verifiedAt = receivedAt;
        data.verifiedById = user.id;
        break;
      case 'reopen':
        data.completedAt = null;
        data.verifiedAt = null;
        data.verifiedById = null;
        break;
      case 'close':
        data.closureReason = comment;
        break;
      case 'remind':
        data.lastReminderAt = receivedAt;
        break;
      case 'escalate':
        if (action.escalatedAt) throw new AppError('CONFLICT', 'Cette action est déjà escaladée.');
        data.escalatedAt = receivedAt;
        data.escalatedById = user.id;
        data.priority = 'URGENT';
        break;
    }
    const updated = await tx.followUpAction.updateMany({ where: { id, status: from }, data });
    if (updated.count === 0)
      throw new AppError('CONFLICT', 'L’action a changé de statut entre-temps.');
    await this.event(
      tx,
      id,
      user.id,
      rule.kind,
      from,
      rule.to ?? from,
      comment,
      // Ordre d'enregistrement : heure serveur. L'heure du terminal est sur l'action (règle 5).
      receivedAt,
    );

    if (transition === 'remind') {
      await notify(tx, [action.assignedToId], user.id, {
        type: 'ACTION_REMINDER',
        title: 'Relance sur une action',
        message: `Action ${action.reference} : relance de l’encadrement${isActionOverdue(action, receivedAt) ? ' (échéance dépassée)' : ''}.`,
        relatedEntityType: 'FollowUpAction',
        relatedEntityId: id,
      });
    }
    if (transition === 'escalate') {
      await notify(
        tx,
        [...(await agencyChiefs(tx, action.agencyId)), action.createdById],
        user.id,
        {
          type: 'ACTION_ESCALATED',
          title: 'Action escaladée',
          message: `Action ${action.reference} escaladée : intervention de l’encadrement demandée.`,
          relatedEntityType: 'FollowUpAction',
          relatedEntityId: id,
        },
      );
    }
    // §5.5 : ouverture et clôture d'action journalisées ; escalade et vérification aussi.
    if (['complete', 'verify', 'reopen', 'close', 'escalate'].includes(transition)) {
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: `ACTION_${rule.kind}`,
        entityType: 'FollowUpAction',
        entityId: id,
        agencyId: action.agencyId,
        before: { status: from },
        after: { status: rule.to ?? from },
        reason: comment,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
    }
    return this.detail(user, id, tx);
  }

  /** Modification par l'encadrement (échéance, responsable, priorité, description), motivée. */
  async update(user: AuthUser, id: string, input: ActionUpdateInput, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.followUpAction.findUnique({ where: { id } });
      assertActionRead(user, a);
      const action = a!;
      assertActionAllowed(
        isManagerOf(user, action),
        'Seul l’encadrement de l’agence peut modifier une action.',
      );
      if (!OPEN.includes(action.status as StoredActionStatus))
        throw new AppError('BUSINESS_RULE', 'Seule une action ouverte ou en cours se modifie.');
      const now = new Date();
      const status = action.status as StoredActionStatus;
      const data: Prisma.FollowUpActionUpdateInput = {};
      if (input.assignedToId && input.assignedToId !== action.assignedToId) {
        await this.assertEligibleAssignee(tx, input.assignedToId, action.agencyId);
        data.assignedToId = input.assignedToId;
        await this.event(tx, id, user.id, 'REASSIGNED', status, status, input.reason, now);
        await notify(tx, [input.assignedToId], user.id, {
          type: 'ACTION_ASSIGNED',
          title: 'Action qui vous est confiée',
          message: `Action ${action.reference} (${ACTION_TYPE_LABELS[action.actionType as ActionType] ?? action.actionType}) réaffectée.`,
          relatedEntityType: 'FollowUpAction',
          relatedEntityId: id,
        });
      }
      if (input.dueAt && new Date(input.dueAt).getTime() < now.getTime() - 5 * 60_000)
        throw new AppError('BUSINESS_RULE', 'La nouvelle échéance doit être future.');
      if (input.dueAt && new Date(input.dueAt).getTime() !== action.dueAt.getTime()) {
        data.dueAt = new Date(input.dueAt);
        await this.event(tx, id, user.id, 'RESCHEDULED', status, status, input.reason, now);
      }
      if (
        (input.priority && input.priority !== action.priority) ||
        (input.description && input.description !== action.description)
      ) {
        if (input.priority) data.priority = input.priority;
        if (input.description) data.description = input.description;
        await this.event(tx, id, user.id, 'UPDATED', status, status, input.reason, now);
      }
      if (Object.keys(data).length === 0)
        throw new AppError('BUSINESS_RULE', 'Aucune modification à enregistrer.');
      await tx.followUpAction.update({ where: { id }, data });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'ACTION_UPDATED',
        entityType: 'FollowUpAction',
        entityId: id,
        agencyId: action.agencyId,
        before: {
          assignedToId: action.assignedToId,
          dueAt: action.dueAt.toISOString(),
          priority: action.priority,
        },
        after: {
          assignedToId: input.assignedToId ?? action.assignedToId,
          dueAt: input.dueAt ?? action.dueAt.toISOString(),
          priority: input.priority ?? action.priority,
        },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.detail(user, id, tx);
    });
  }

  // ----------------------------------------------------------------- lecture

  async list(user: AuthUser, q: ActionListQuery) {
    const scope = actionScopeWhere(user);
    if (!scope) throw forbidden();
    const now = new Date();
    const filters: Prisma.FollowUpActionWhereInput[] = [scope];
    const readScope = grantedScope(user.permissions, 'action', 'read')!;
    if (q.agencyId)
      filters.push({
        agencyId: { in: restrictAgencyFilter(accessibleAgencyIds(user, readScope), [q.agencyId]) },
      });
    if (q.mine) filters.push({ assignedToId: user.id });
    if (q.assignedToId) filters.push({ assignedToId: q.assignedToId });
    if (q.missionId) filters.push({ missionId: q.missionId });
    if (q.actionType) filters.push({ actionType: q.actionType });
    if (q.escalated !== undefined)
      filters.push(q.escalated ? { escalatedAt: { not: null } } : { escalatedAt: null });
    if (q.open === true) filters.push({ status: { in: OPEN } });
    if (q.open === false) filters.push({ status: { notIn: OPEN } });
    if (q.status === 'OVERDUE') filters.push({ status: { in: OPEN }, dueAt: { lt: now } });
    else if (q.status === 'OPEN' || q.status === 'IN_PROGRESS')
      filters.push({ status: q.status, dueAt: { gte: now } });
    else if (q.status) filters.push({ status: q.status });
    if (q.dueFrom) filters.push({ dueAt: { gte: new Date(q.dueFrom) } });
    if (q.dueTo) filters.push({ dueAt: { lt: new Date(q.dueTo) } });
    if (q.q)
      filters.push({
        OR: [
          { reference: { contains: q.q, mode: 'insensitive' } },
          { description: { contains: q.q, mode: 'insensitive' } },
        ],
      });
    const [field, dir] = q.sort.split(':') as ['dueAt' | 'createdAt', 'asc' | 'desc'];
    const where = { AND: filters };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.followUpAction.findMany({
        where,
        include: listInclude,
        orderBy: [{ [field]: dir }, { reference: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.followUpAction.count({ where }),
    ]);
    const ctx = await this.context(rows, this.prisma);
    return {
      items: rows.map((r) => this.summary(r, ctx, now)),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async detail(user: AuthUser, id: string, db: Db = this.prisma): Promise<ActionDetail> {
    const row = await db.followUpAction.findUnique({
      where: { id },
      include: {
        ...listInclude,
        history: { orderBy: { changedAt: 'asc' } },
        discrepancies: { select: { counterVerificationId: true, fieldCode: true } },
      },
    });
    assertActionRead(user, row);
    const r = row!;
    const now = new Date();
    const ctx = await this.context([r], db, [
      r.createdById,
      ...(r.verifiedById ? [r.verifiedById] : []),
      ...r.history.map((h) => h.changedById),
    ]);
    const name = (uid: string) => ctx.names.get(uid) ?? '—';
    const status = r.status as StoredActionStatus;
    const isAssignee = r.assignedToId === user.id && canOnAction(user, 'update', r);
    const allowed = allowedActionTransitions(status).filter((t) => {
      const actor =
        t === 'start' || t === 'complete'
          ? 'assignee'
          : t === 'verify' || t === 'reopen'
            ? 'verifier'
            : t === 'escalate'
              ? 'assignee_or_manager'
              : 'manager';
      if (t === 'escalate' && r.escalatedAt) return false;
      return actor === 'assignee'
        ? isAssignee
        : actor === 'verifier'
          ? canVerifyAction(user, r)
          : actor === 'manager'
            ? isManagerOf(user, r)
            : isAssignee || isManagerOf(user, r);
    }) as string[];
    if (OPEN.includes(status) && isManagerOf(user, r)) allowed.push('update');

    const labels = await this.discrepancyLabels(r.discrepancies, db);
    return {
      ...this.summary(r, ctx, now),
      createdBy: { id: r.createdById, name: name(r.createdById) },
      sourceReportId: r.sourceReportId,
      startedAt: iso(r.startedAt),
      completedAtDevice: iso(r.completedAtDevice),
      completedReceivedAt: iso(r.completedReceivedAt),
      completedOnTime: r.completedAt ? completedOnTime(r) : null,
      completionNote: r.completionNote,
      completionEvidenceId: r.completionEvidenceId,
      verifiedAt: iso(r.verifiedAt),
      verifiedBy: r.verifiedById ? { id: r.verifiedById, name: name(r.verifiedById) } : null,
      closureReason: r.closureReason,
      lastReminderAt: iso(r.lastReminderAt),
      discrepancies: r.discrepancies.map((d) => ({
        verificationId: d.counterVerificationId,
        fieldCode: d.fieldCode,
        label: labels.get(`${d.counterVerificationId}:${d.fieldCode}`) ?? d.fieldCode,
      })),
      history: r.history.map((h) => ({
        id: h.id,
        kind: h.kind as ActionEventKind,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        comment: h.comment,
        changedBy: name(h.changedById),
        changedAt: h.changedAt.toISOString(),
      })),
      allowedActions: allowed,
    };
  }

  private async discrepancyLabels(
    rows: { counterVerificationId: string; fieldCode: string }[],
    db: Db,
  ) {
    const map = new Map<string, string>();
    if (rows.length === 0) return map;
    const cvs = await db.counterVerification.findMany({
      where: { id: { in: rows.map((r) => r.counterVerificationId) } },
      select: { id: true, findingsJson: true },
    });
    for (const cv of cvs) {
      const findings = cv.findingsJson as { rows?: { fieldCode: string; label: string }[] } | null;
      for (const row of findings?.rows ?? []) map.set(`${cv.id}:${row.fieldCode}`, row.label);
    }
    return map;
  }

  private async context(rows: ActionRow[], db: Db, extraUserIds: string[] = []) {
    const users = await db.user.findMany({
      where: { id: { in: [...new Set([...rows.map((r) => r.assignedToId), ...extraUserIds])] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const agencies = await db.agency.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.agencyId))] } },
      select: { id: true, name: true },
    });
    return {
      names: new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`])),
      agencies: new Map(agencies.map((a) => [a.id, a])),
    };
  }

  private summary(
    r: ActionRow,
    ctx: Awaited<ReturnType<ActionsService['context']>>,
    now: Date,
  ): ActionSummary {
    return {
      id: r.id,
      reference: r.reference,
      actionType: r.actionType as ActionType,
      description: r.description,
      status: effectiveActionStatus(r, now),
      storedStatus: r.status as StoredActionStatus,
      overdue: isActionOverdue(r, now),
      priority: r.priority,
      dueAt: r.dueAt.toISOString(),
      agency: ctx.agencies.get(r.agencyId) ?? { id: r.agencyId, name: '—' },
      assignedTo: { id: r.assignedToId, name: ctx.names.get(r.assignedToId) ?? '—' },
      mission: r.mission,
      clientLabel: r.client?.displayName ?? null,
      fromReport: !!r.sourceReportId,
      escalatedAt: iso(r.escalatedAt),
      completedAt: iso(r.completedAt),
      createdAt: r.createdAt.toISOString(),
    };
  }
}
