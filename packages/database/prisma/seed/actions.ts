// Étape 4, lot 4.2 — actions de suivi de démonstration (§6.5, D-025).
// Les actions des rapports sont dérivées par la MÊME règle partagée que l'API (actionFromReport),
// puis leur avancement est simulé selon l'échéance : réalisées dans les délais ou en retard,
// vérifiées, clôturées, encore ouvertes, échues, escaladées. S'y ajoutent des actions
// correctives sur une partie des écarts qualifiés de contre-vérification.
import {
  type ActionEventKind,
  THRESHOLDS,
  type StoredActionStatus,
  actionFromReport,
} from '@cecaw/shared';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.ts';
import { type Rng, pad, seedId } from './random.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export async function seedActions(prisma: PrismaClient, rng: Rng, anchor: Date) {
  const reports = await prisma.report.findMany({
    where: {
      status: 'SUBMITTED',
      mission: { missionType: { domain: { not: 'CONTROL' } } },
    },
    include: {
      mission: {
        select: { id: true, agencyId: true, targetType: true, targetId: true, plannedById: true },
      },
    },
    orderBy: { id: 'asc' },
  });
  if (reports.length === 0) return { actions: 0, skipped: true };
  if (await prisma.followUpAction.count({ where: { sourceReportId: { not: null } } }))
    return { actions: 0, skipped: true };

  // Encadrement par agence : vérifie, relance, escalade.
  const managers = new Map<string, string[]>();
  for (const u of await prisma.user.findMany({
    where: {
      active: true,
      agencyId: { not: null },
      roles: { some: { role: { code: { in: ['SUPERVISEUR', 'CHEF_AGENCE'] } } } },
    },
    select: { id: true, agencyId: true, roles: { select: { role: { select: { code: true } } } } },
    orderBy: { employeeCode: 'asc' },
  })) {
    managers.set(u.agencyId!, [...(managers.get(u.agencyId!) ?? []), u.id]);
  }

  const actions: Prisma.FollowUpActionCreateManyInput[] = [];
  const events: Prisma.FollowUpActionEventCreateManyInput[] = [];
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  const links: { discrepancyId: string; actionId: string }[] = [];
  let seq = 0;
  const now = anchor.getTime();

  const simulate = (a: {
    id: string;
    reference: string;
    agencyId: string;
    missionId: string;
    clientId: string | null;
    assignedToId: string;
    createdById: string;
    actionType: string;
    description: string;
    dueAt: Date;
    createdAt: Date;
    priority: Prisma.FollowUpActionCreateManyInput['priority'];
    sourceReportId: string | null;
    corrective: boolean;
  }) => {
    const pool = managers.get(a.agencyId) ?? [];
    const manager = pool.length ? rng.pick(pool) : a.createdById;
    let status: StoredActionStatus = 'OPEN';
    const ev = (
      kind: ActionEventKind,
      to: StoredActionStatus,
      at: Date,
      by: string,
      c?: string,
    ) => {
      events.push({
        id: seedId('action-event', `${a.id}:${events.length}`),
        actionId: a.id,
        kind,
        fromStatus: kind === 'CREATED' ? null : status,
        toStatus: to,
        comment: c ?? null,
        changedById: by,
        changedAt: at,
      });
      status = to;
    };
    ev(
      'CREATED',
      'OPEN',
      a.createdAt,
      a.createdById,
      a.corrective
        ? 'Action corrective consécutive à une contre-vérification'
        : 'Créée à partir des actions à poursuivre du rapport',
    );
    const row: Prisma.FollowUpActionCreateManyInput = {
      id: a.id,
      reference: a.reference,
      missionId: a.missionId,
      agencyId: a.agencyId,
      clientId: a.clientId,
      assignedToId: a.assignedToId,
      actionType: a.actionType,
      description: a.description,
      dueAt: a.dueAt,
      priority: a.priority,
      sourceReportId: a.sourceReportId,
      createdById: a.createdById,
      createdAt: a.createdAt,
    };
    const due = a.dueAt.getTime();
    const created = a.createdAt.getTime();
    const elapsed = Math.min(now, due + 10 * DAY) - created;
    // Avancement : une action à échéance passée est en général terminée ; une part reste échue.
    const pastDue = due < now;
    const doneChance = pastDue ? 0.88 : 0.12;
    if (elapsed > HOUR && rng.chance(0.6)) {
      const started = new Date(created + Math.min(elapsed * 0.2, 2 * DAY));
      row.startedAt = started;
      ev(
        'STARTED',
        'IN_PROGRESS',
        new Date(started.getTime() + rng.int(1, 60) * 1000),
        a.assignedToId,
      );
    }
    if (rng.chance(doneChance)) {
      // ~85 % dans les délais (K05), le reste après l'échéance.
      const onTime = rng.chance(0.85);
      const completedAt = onTime
        ? new Date(created + rng.next() * Math.max(HOUR, Math.min(due, now) - created))
        : new Date(Math.min(now - HOUR, due + rng.int(1, 6) * DAY));
      if (completedAt.getTime() > created) {
        const received = new Date(completedAt.getTime() + rng.int(1, 120) * 60_000);
        if (received.getTime() < now) {
          Object.assign(row, {
            completedAt,
            completedAtDevice: completedAt,
            completedReceivedAt: received,
            completionNote: 'Action réalisée (données de démonstration).',
          });
          ev(
            'COMPLETED',
            'COMPLETED',
            received,
            a.assignedToId,
            'Action réalisée (données de démonstration).',
          );
          const verifiedAt = new Date(received.getTime() + rng.int(2, 72) * HOUR);
          if (verifiedAt.getTime() < now && rng.chance(0.75)) {
            Object.assign(row, { verifiedAt, verifiedById: manager });
            ev('VERIFIED', 'VERIFIED', verifiedAt, manager);
            const closedAt = new Date(verifiedAt.getTime() + rng.int(1, 48) * HOUR);
            if (closedAt.getTime() < now && rng.chance(0.7)) {
              row.closureReason = 'Réalisation vérifiée.';
              ev('CLOSED', 'CLOSED', closedAt, manager, 'Réalisation vérifiée.');
            }
          }
        }
      }
    } else if (pastDue) {
      // Action échue : relancée, parfois escaladée (F-017).
      if (rng.chance(0.5)) {
        const at = new Date(Math.min(now - HOUR, due + rng.int(1, 3) * DAY));
        row.lastReminderAt = at;
        ev('REMINDED', status, at, manager);
        if (due + DAY < now)
          notifications.push({
            id: seedId('notification', `${a.id}:remind`),
            recipientId: a.assignedToId,
            type: 'ACTION_REMINDER',
            title: 'Relance sur une action',
            message: `Action ${a.reference} : relance de l’encadrement (échéance dépassée).`,
            relatedEntityType: 'FollowUpAction',
            relatedEntityId: a.id,
            createdAt: at,
          });
      }
      if (rng.chance(0.2)) {
        const at = new Date(Math.min(now - HOUR, due + rng.int(3, 8) * DAY));
        Object.assign(row, { escalatedAt: at, escalatedById: manager, priority: 'URGENT' });
        ev('ESCALATED', status, at, manager, 'Échéance dépassée sans réalisation.');
      }
    }
    row.status = status;
    actions.push(row);
    if (a.corrective && a.createdAt.getTime() > now - 14 * DAY)
      notifications.push({
        id: seedId('notification', `${a.id}:assigned`),
        recipientId: a.assignedToId,
        type: 'ACTION_ASSIGNED',
        title: 'Nouvelle action à réaliser',
        message: `Action ${a.reference} (action corrective).`,
        relatedEntityType: 'FollowUpAction',
        relatedEntityId: a.id,
        createdAt: a.createdAt,
        ...(status !== 'OPEN' ? { readAt: new Date(a.createdAt.getTime() + HOUR) } : {}),
      });
  };

  const defaultDays = THRESHOLDS.DEFAULT_ACTION_DUE_DAYS.defaultValue;
  for (const r of reports) {
    const proposal = actionFromReport(
      (r.payloadJson ?? {}) as Record<string, unknown>,
      r.recordedAtDevice ?? r.createdAt,
      defaultDays,
    );
    if (!proposal) continue;
    seq += 1;
    const createdAt = r.submittedAtServer ?? r.createdAt;
    simulate({
      id: seedId('action', r.id),
      reference: `ACT-${createdAt.getUTCFullYear()}-${pad(seq, 6)}`,
      agencyId: r.mission.agencyId,
      missionId: r.mission.id,
      clientId: r.mission.targetType === 'CLIENT' ? r.mission.targetId : null,
      assignedToId: r.authorId,
      createdById: r.authorId,
      actionType: proposal.actionType,
      description: proposal.description,
      dueAt: proposal.dueAt,
      createdAt,
      priority: proposal.priority,
      sourceReportId: r.id,
      corrective: false,
    });
  }

  // Actions correctives : une partie des écarts qualifiés moyens ou élevés.
  const discrepancies = await prisma.verificationDiscrepancy.findMany({
    where: { severity: { in: ['MEDIUM', 'HIGH'] }, actionId: null },
    include: {
      counterVerification: {
        select: {
          originalMission: {
            select: { id: true, agencyId: true, targetType: true, targetId: true },
          },
          originalReport: { select: { authorId: true } },
        },
      },
    },
    orderBy: { id: 'asc' },
  });
  for (const d of discrepancies) {
    if (!rng.chance(0.6) || !d.qualifiedAt || !d.qualifiedById) continue;
    const m = d.counterVerification.originalMission;
    seq += 1;
    const id = seedId('action', `corrective:${d.id}`);
    simulate({
      id,
      reference: `ACT-${d.qualifiedAt.getUTCFullYear()}-${pad(seq, 6)}`,
      agencyId: m.agencyId,
      missionId: m.id,
      clientId: m.targetType === 'CLIENT' ? m.targetId : null,
      assignedToId: d.counterVerification.originalReport.authorId,
      createdById: d.qualifiedById,
      actionType: 'CORRECTIVE',
      description:
        'Revoir le constat avec l’agent et compléter le dossier (écart de contre-vérification).',
      dueAt: new Date(d.qualifiedAt.getTime() + rng.int(5, 15) * DAY),
      createdAt: new Date(d.qualifiedAt.getTime() + 10 * 60_000),
      priority: d.severity === 'HIGH' ? 'HIGH' : 'NORMAL',
      sourceReportId: null,
      corrective: true,
    });
    links.push({ discrepancyId: d.id, actionId: id });
  }

  const chunk = async <T>(rows: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 1000) await insert(rows.slice(i, i + 1000));
  };
  await chunk(actions, (data) => prisma.followUpAction.createMany({ data, skipDuplicates: true }));
  await chunk(events, (data) =>
    prisma.followUpActionEvent.createMany({ data, skipDuplicates: true }),
  );
  await chunk(notifications, (data) =>
    prisma.notification.createMany({ data, skipDuplicates: true }),
  );
  for (const l of links)
    await prisma.verificationDiscrepancy.update({
      where: { id: l.discrepancyId },
      data: { actionId: l.actionId },
    });
  const overdue = actions.filter(
    (a) => (a.status === 'OPEN' || a.status === 'IN_PROGRESS') && new Date(a.dueAt).getTime() < now,
  ).length;
  return {
    actions: actions.length,
    corrective: links.length,
    overdue,
    notifications: notifications.length,
    skipped: false,
  };
}
