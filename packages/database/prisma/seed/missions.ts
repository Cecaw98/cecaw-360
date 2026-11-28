// Seed — types de mission et historique de missions sur la période (D-012, D-013, D-014).
// Données fictives, déterministes. Les missions passées « réalisées » recevront leurs visites et
// rapports à l'étape 3 (seed incrémental).
import { MISSION_TYPES, type MissionStatus } from '@cecaw/shared';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.ts';
import { AGENCIES } from './reference-data.ts';
import { type Rng, addDays, pad, seedId } from './random.ts';
import type { SeedUser } from './users.ts';

const CANCEL_REASONS = [
  'Client absent de façon prolongée (voyage)',
  'Doublon avec une visite déjà réalisée par un collègue',
  'Dossier soldé avant la visite',
  'Mission non réalisée dans les délais, annulée par le superviseur',
  'Zone inaccessible (intempéries)',
];
const POSTPONE_REASONS = [
  'Client indisponible, rendez-vous à reprogrammer',
  'Agent mobilisé sur une urgence de l’agence',
  'Route impraticable après la pluie',
  'Réunion d’agence imprévue',
];
const SPONTANEOUS_REASONS = [
  'Opportunité rencontrée sur le marché',
  'Client croisé dans la zone, visite immédiate',
  'Signalement d’un voisin sur la situation du débiteur',
];
const REASSIGN_REASONS = [
  'Agent initial en congé',
  'Rééquilibrage de la charge',
  'Agent initial en formation',
];

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface MissionVolumes {
  /** Missions par agent terrain et par jour ouvré (moyenne). */
  perAgentPerDay: number;
  /** Missions par agent de recouvrement et par jour ouvré (moyenne). */
  perRecoveryPerDay: number;
  /** Jours de planification future à générer. */
  futureDays: number;
}

export async function seedMissionTypes(prisma: PrismaClient) {
  for (const t of MISSION_TYPES) {
    const data = {
      name: t.name,
      domain: t.domain,
      requiresGps: t.requiresGps,
      requiresPhoto: t.requiresPhoto,
      requiresSupervisorReview: t.requiresSupervisorReview,
      spontaneousAllowed: t.spontaneousAllowed,
      active: true,
    };
    await prisma.missionType.upsert({
      where: { code: t.code },
      create: { id: seedId('mission-type', t.code), code: t.code, ...data },
      update: data,
    });
  }
}

interface HistoryStep {
  from: MissionStatus | null;
  to: MissionStatus;
  action: string;
  at: Date;
  by: string;
  reason?: string;
}

export async function seedMissions(
  prisma: PrismaClient,
  rng: Rng,
  plan: SeedUser[],
  anchor: Date,
  historyStart: Date,
  volumes: MissionVolumes,
) {
  // Idempotence : si le seed a déjà généré ses missions, on ne les régénère pas (changer
  // DEMO_ANCHOR_DATE exige pnpm db:reset:demo).
  if (
    await prisma.mission.findUnique({ where: { id: seedId('mission', 1) }, select: { id: true } })
  ) {
    return { missions: 0, skipped: true };
  }

  const types = new Map(MISSION_TYPES.map((t) => [t.code, t]));
  const typeId = (code: string) => seedId('mission-type', code);
  const clients = await prisma.clientReference.findMany({
    select: { id: true, agencyId: true, displayName: true, assignedAgentId: true },
    orderBy: { sourceClientId: 'asc' },
  });
  const prospects = await prisma.prospect.findMany({
    select: { id: true, agencyId: true, firstName: true, lastName: true, businessName: true },
    orderBy: { reference: 'asc' },
  });
  const locations = await prisma.location.findMany({
    select: { id: true, ownerId: true },
    orderBy: { id: 'asc' },
  });
  const locationOf = new Map<string, string>();
  for (const l of locations) if (!locationOf.has(l.ownerId)) locationOf.set(l.ownerId, l.id);

  const byAgency = <T extends { agencyId: string }>(items: T[]) => {
    const m = new Map<string, T[]>();
    for (const i of items) m.set(i.agencyId, [...(m.get(i.agencyId) ?? []), i]);
    return m;
  };
  const clientsByAgency = byAgency(clients);
  const prospectsByAgency = byAgency(prospects);

  const workers = plan.filter(
    (u) => (u.role === 'AGENT_TERRAIN' || u.role === 'RECOUVREMENT') && u.agencyCode,
  );
  const workersByAgency = new Map<string, SeedUser[]>();
  for (const w of workers)
    workersByAgency.set(w.agencyCode!, [...(workersByAgency.get(w.agencyCode!) ?? []), w]);
  // Performance propre à chaque agent : taux de réalisation et propension au retard.
  const performance = new Map(workers.map((w) => [w.employeeCode, 0.72 + rng.next() * 0.23]));

  const missions: Prisma.MissionCreateManyInput[] = [];
  const assignments: Prisma.MissionAssignmentCreateManyInput[] = [];
  const history: Prisma.MissionStatusHistoryCreateManyInput[] = [];
  let seq = 0;

  const agentDomains = [
    ['PROSPECTION_VISIT', 0.32],
    ['CREDIT_FIELD_SURVEY', 0.14],
    ['CREDIT_POST_DISBURSEMENT', 0.1],
    ['GUARANTEE_LOCATION', 0.1],
    ['MOBILE_SAVINGS_SUPERVISION', 0.16],
    ['RECOVERY_VISIT', 0.18],
  ] as const;
  const pickType = (worker: SeedUser): string => {
    if (worker.role === 'RECOUVREMENT') return 'RECOVERY_VISIT';
    let r = rng.next();
    for (const [code, w] of agentDomains) {
      if (r < w) return code;
      r -= w;
    }
    return 'PROSPECTION_VISIT';
  };

  const lastDay = addDays(anchor, volumes.futureDays);
  for (let day = new Date(historyStart); day <= lastDay; day = addDays(day, 1)) {
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const isAugust = day.getUTCMonth() === 7;
    const daysAgo = Math.round((anchor.getTime() - day.getTime()) / DAY);

    for (const agency of AGENCIES) {
      const agencyId = seedId('agency', agency.code);
      const supervisorId = seedId('user', `SUP-${agency.code.slice(-2)}`);
      const team = workersByAgency.get(agency.code) ?? [];
      for (const worker of team) {
        const mean =
          worker.role === 'RECOUVREMENT' ? volumes.perRecoveryPerDay : volumes.perAgentPerDay;
        const count = Math.max(0, Math.round(mean * (isAugust ? 0.6 : 1) + (rng.next() - 0.5) * 2));
        for (let k = 0; k < count; k++) {
          const typeCode = pickType(worker);
          const type = types.get(typeCode)!;
          const isProspect = type.targetTypes[0] === 'PROSPECT';
          const pool = isProspect ? prospectsByAgency.get(agencyId) : clientsByAgency.get(agencyId);
          if (!pool || pool.length === 0) continue;
          // Réalisme : la plupart des visites portent sur une adresse déjà connue (lieu enregistré).
          const located = (pool as { id: string }[]).filter((p) => locationOf.has(p.id));
          const candidates = located.length > 0 && rng.chance(0.85) ? located : pool;
          const target = rng.pick(
            candidates as readonly ({ id: string } & Record<string, unknown>)[],
          );
          const label = isProspect
            ? ((target.businessName as string | null) ??
              `${target.lastName as string} ${target.firstName as string}`)
            : (target.displayName as string);

          seq += 1;
          const id = seedId('mission', seq);
          const agentId = seedId('user', worker.employeeCode);
          const startLocalHour = 8 + rng.int(0, 7);
          const start = new Date(
            day.getTime() + (startLocalHour - 1) * 60 * MINUTE + rng.int(0, 3) * 15 * MINUTE,
          );
          const end = new Date(start.getTime() + rng.int(3, 8) * 15 * MINUTE);
          const perf = performance.get(worker.employeeCode)!;

          const spontaneous =
            worker.role !== 'RECOUVREMENT' || rng.chance(0.5)
              ? type.declarable && rng.chance(type.spontaneousAllowed ? 0.06 : 0.01)
              : false;
          const createdAt = spontaneous
            ? new Date(start.getTime() - rng.int(5, 30) * MINUTE)
            : new Date(start.getTime() - rng.int(1, 10) * DAY);
          const steps: HistoryStep[] = [];
          let assignee: string | null = agentId;
          let startedAt: Date | null = null;
          let completedAt: Date | null = null;
          let closedAt: Date | null = null;
          let cancellationReason: string | null = null;
          let postponedReason: string | null = null;

          if (spontaneous) {
            steps.push({
              from: null,
              to: 'DECLARED',
              action: 'declare',
              at: createdAt,
              by: agentId,
              reason: undefined,
            });
            if (!type.spontaneousAllowed) {
              steps.push({
                from: 'DECLARED',
                to: 'ASSIGNED',
                action: 'assign',
                at: new Date(createdAt.getTime() + 20 * MINUTE),
                by: supervisorId,
              });
            }
          } else {
            steps.push({
              from: null,
              to: 'PLANNED',
              action: 'plan',
              at: createdAt,
              by: supervisorId,
            });
          }

          // Réaffectation (≈5 %) : un premier agent, révoqué avec motif.
          let previousAgent: string | null = null;
          if (!spontaneous && team.length > 1 && rng.chance(0.05)) {
            const others = team.filter((t) => t.employeeCode !== worker.employeeCode);
            previousAgent = seedId('user', rng.pick(others).employeeCode);
          }

          const assign = (at: Date) => {
            if (previousAgent) {
              steps.push({
                from: 'PLANNED',
                to: 'ASSIGNED',
                action: 'assign',
                at,
                by: supervisorId,
              });
              const reassignAt = new Date(at.getTime() + rng.int(2, 20) * 60 * MINUTE);
              steps.push({
                from: 'ASSIGNED',
                to: 'ASSIGNED',
                action: 'reassign',
                at: reassignAt,
                by: supervisorId,
                reason: rng.pick(REASSIGN_REASONS),
              });
              assignments.push(
                {
                  id: seedId('assignment', `${seq}:0`),
                  missionId: id,
                  agentId: previousAgent,
                  assignedById: supervisorId,
                  assignedAt: at,
                  revokedAt: reassignAt,
                },
                {
                  id: seedId('assignment', `${seq}:1`),
                  missionId: id,
                  agentId,
                  assignedById: supervisorId,
                  assignedAt: reassignAt,
                  reason: steps.at(-1)!.reason!,
                },
              );
            } else {
              steps.push({
                from: 'PLANNED',
                to: 'ASSIGNED',
                action: 'assign',
                at,
                by: supervisorId,
              });
              assignments.push({
                id: seedId('assignment', `${seq}:0`),
                missionId: id,
                agentId,
                assignedById: supervisorId,
                assignedAt: at,
              });
            }
          };

          const current = () => steps.at(-1)!.to;

          if (daysAgo > 0) {
            // Mission passée
            const r = rng.next();
            const lateShare = (1 - perf) * 0.45;
            if (!spontaneous) assign(new Date(createdAt.getTime() + rng.int(10, 120) * MINUTE));
            else if (spontaneous && type.spontaneousAllowed) {
              assignments.push({
                id: seedId('assignment', `${seq}:0`),
                missionId: id,
                agentId,
                assignedById: agentId,
                assignedAt: createdAt,
                reason: 'Sortie spontanée déclarée par l’agent',
              });
            } else {
              assignments.push({
                id: seedId('assignment', `${seq}:0`),
                missionId: id,
                agentId,
                assignedById: supervisorId,
                assignedAt: steps.at(-1)!.at,
              });
            }

            if (!spontaneous && r < 0.05) {
              cancellationReason = rng.pick(CANCEL_REASONS.slice(0, 3).concat(CANCEL_REASONS[4]!));
              steps.push({
                from: current(),
                to: 'CANCELLED',
                action: 'cancel',
                at: new Date(start.getTime() - rng.int(1, 20) * 60 * MINUTE),
                by: supervisorId,
                reason: cancellationReason,
              });
            } else if (!spontaneous && r < 0.09) {
              postponedReason = rng.pick(POSTPONE_REASONS);
              steps.push({
                from: current(),
                to: 'POSTPONED',
                action: 'postpone',
                at: new Date(start.getTime() - rng.int(1, 12) * 60 * MINUTE),
                by: supervisorId,
                reason: postponedReason,
              });
            } else if (!spontaneous && r < 0.09 + lateShare) {
              if (daysAgo <= 21) {
                // Non réalisée et en retard (statut antérieur à la soumission, fin prévue dépassée).
                if (rng.chance(0.4))
                  steps.push({
                    from: current(),
                    to: 'ACCEPTED',
                    action: 'accept',
                    at: new Date(start.getTime() - 2 * 60 * MINUTE),
                    by: agentId,
                  });
              } else {
                cancellationReason = CANCEL_REASONS[3]!;
                steps.push({
                  from: current(),
                  to: 'CANCELLED',
                  action: 'cancel',
                  at: addDays(end, rng.int(3, 10)),
                  by: supervisorId,
                  reason: cancellationReason,
                });
              }
            } else {
              // Réalisée : démarrage, rapport soumis, clôture (D-014).
              if (current() === 'ASSIGNED' && rng.chance(0.5)) {
                steps.push({
                  from: 'ASSIGNED',
                  to: 'ACCEPTED',
                  action: 'accept',
                  at: new Date(start.getTime() - rng.int(30, 600) * MINUTE),
                  by: agentId,
                });
              }
              startedAt = new Date(start.getTime() + rng.int(-10, 40) * MINUTE);
              completedAt = new Date(startedAt.getTime() + rng.int(30, 95) * MINUTE);
              steps.push({
                from: current(),
                to: 'IN_PROGRESS',
                action: 'start',
                at: startedAt,
                by: agentId,
              });
              const submittedAt = new Date(
                completedAt.getTime() + rng.int(3, perf > 0.85 ? 40 : 300) * MINUTE,
              );
              steps.push({
                from: 'IN_PROGRESS',
                to: 'REPORT_SUBMITTED',
                action: 'submit_report',
                at: submittedAt,
                by: agentId,
              });
              if (!type.requiresSupervisorReview) {
                closedAt = submittedAt;
                steps.push({
                  from: 'REPORT_SUBMITTED',
                  to: 'CLOSED',
                  action: 'close',
                  at: closedAt,
                  by: agentId,
                  reason: 'Clôture automatique à la soumission (D-014)',
                });
              } else if (daysAgo > 10 || rng.chance(0.4)) {
                closedAt = new Date(submittedAt.getTime() + rng.int(1, 4) * DAY);
                if (closedAt.getTime() > anchor.getTime())
                  closedAt = new Date(anchor.getTime() - 60 * MINUTE);
                steps.push({
                  from: 'REPORT_SUBMITTED',
                  to: 'CLOSED',
                  action: 'close',
                  at: closedAt,
                  by: supervisorId,
                  reason: 'Rapport relu par le superviseur (D-014)',
                });
              }
            }
          } else if (daysAgo === 0) {
            // Missions du jour
            if (spontaneous && type.spontaneousAllowed) {
              assignments.push({
                id: seedId('assignment', `${seq}:0`),
                missionId: id,
                agentId,
                assignedById: agentId,
                assignedAt: createdAt,
                reason: 'Sortie spontanée déclarée par l’agent',
              });
            } else if (spontaneous) {
              assignments.push({
                id: seedId('assignment', `${seq}:0`),
                missionId: id,
                agentId,
                assignedById: supervisorId,
                assignedAt: steps.at(-1)!.at,
              });
            } else {
              assign(new Date(createdAt.getTime() + rng.int(10, 120) * MINUTE));
            }
            if (current() === 'ASSIGNED' && rng.chance(0.35)) {
              steps.push({
                from: 'ASSIGNED',
                to: 'ACCEPTED',
                action: 'accept',
                at: new Date(anchor.getTime() - rng.int(30, 600) * MINUTE),
                by: agentId,
              });
            }
          } else {
            // Planification future : une part reste à affecter.
            if (spontaneous) {
              seq -= 1;
              continue;
            }
            if (rng.chance(0.7)) assign(new Date(createdAt.getTime() + rng.int(10, 600) * MINUTE));
            else assignee = null;
          }

          const status: MissionStatus = current();
          const scheduledAfterPostpone = status === 'POSTPONED' && rng.chance(0.5);
          missions.push({
            id,
            reference: `MIS-${start.getUTCFullYear()}-${pad(seq, 6)}`,
            missionTypeId: typeId(typeCode),
            title: `${type.name} — ${label}`,
            description: spontaneous ? null : `Mission planifiée par l’agence (${agency.name}).`,
            agencyId,
            zoneId: seedId('zone', `ZN-${agency.code}-${rng.int(1, 2)}`),
            targetType: isProspect ? 'PROSPECT' : 'CLIENT',
            targetId: target.id,
            locationId: locationOf.get(target.id) ?? null,
            assignedToId: assignee,
            plannedById: spontaneous ? null : supervisorId,
            createdById: spontaneous ? agentId : supervisorId,
            scheduledStartAt: scheduledAfterPostpone ? addDays(start, rng.int(14, 30)) : start,
            scheduledEndAt: scheduledAfterPostpone ? addDays(end, rng.int(14, 30)) : end,
            priority: rng.chance(0.1) ? 'HIGH' : rng.chance(0.03) ? 'URGENT' : 'NORMAL',
            status,
            spontaneous,
            spontaneousReason: spontaneous ? rng.pick(SPONTANEOUS_REASONS) : null,
            cancellationReason,
            postponedReason,
            startedAt,
            completedAt,
            closedAt,
            createdAt,
          });
          for (const [i, s] of steps.entries()) {
            history.push({
              id: seedId('mission-history', `${seq}:${i}`),
              missionId: id,
              fromStatus: s.from,
              toStatus: s.to,
              action: s.action,
              reason:
                s.reason ??
                (s.action === 'declare' ? (missions.at(-1)!.spontaneousReason ?? null) : null),
              changedById: s.by,
              changedAt: s.at,
            });
          }

          // Doublon volontaire (≈3 % des visites de recouvrement) : un collègue programmé chez
          // le même débiteur dans les deux jours, pour illustrer l'alerte de coordination (D-010).
          if (
            typeCode === 'RECOVERY_VISIT' &&
            daysAgo >= -5 &&
            daysAgo <= 30 &&
            team.length > 1 &&
            rng.chance(0.03)
          ) {
            const colleague = rng.pick(team.filter((t) => t.employeeCode !== worker.employeeCode));
            seq += 1;
            const dupId = seedId('mission', seq);
            const dupStart = new Date(start.getTime() + rng.int(1, 2) * DAY);
            const colleagueId = seedId('user', colleague.employeeCode);
            missions.push({
              id: dupId,
              reference: `MIS-${dupStart.getUTCFullYear()}-${pad(seq, 6)}`,
              missionTypeId: typeId(typeCode),
              title: `${type.name} — ${label}`,
              description: 'Relance planifiée par un second gestionnaire.',
              agencyId,
              targetType: 'CLIENT',
              targetId: target.id,
              locationId: locationOf.get(target.id) ?? null,
              assignedToId: colleagueId,
              plannedById: supervisorId,
              createdById: supervisorId,
              scheduledStartAt: dupStart,
              scheduledEndAt: new Date(dupStart.getTime() + 60 * MINUTE),
              status: 'ASSIGNED',
              duplicateJustification: rng.chance(0.5)
                ? 'Relance distincte demandée par le chef d’agence'
                : null,
              createdAt: new Date(dupStart.getTime() - 2 * DAY),
            });
            assignments.push({
              id: seedId('assignment', `${seq}:0`),
              missionId: dupId,
              agentId: colleagueId,
              assignedById: supervisorId,
              assignedAt: new Date(dupStart.getTime() - 2 * DAY),
            });
            history.push(
              {
                id: seedId('mission-history', `${seq}:0`),
                missionId: dupId,
                fromStatus: null,
                toStatus: 'PLANNED',
                action: 'plan',
                changedById: supervisorId,
                changedAt: new Date(dupStart.getTime() - 2 * DAY),
              },
              {
                id: seedId('mission-history', `${seq}:1`),
                missionId: dupId,
                fromStatus: 'PLANNED',
                toStatus: 'ASSIGNED',
                action: 'assign',
                changedById: supervisorId,
                changedAt: new Date(dupStart.getTime() - 2 * DAY + 10 * MINUTE),
              },
            );
          }
        }
      }
    }
  }

  const chunk = async <T>(rows: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 1000) await insert(rows.slice(i, i + 1000));
  };
  await chunk(missions, (data) => prisma.mission.createMany({ data, skipDuplicates: true }));
  await chunk(assignments, (data) =>
    prisma.missionAssignment.createMany({ data, skipDuplicates: true }),
  );
  await chunk(history, (data) =>
    prisma.missionStatusHistory.createMany({ data, skipDuplicates: true }),
  );
  return {
    missions: missions.length,
    assignments: assignments.length,
    history: history.length,
    skipped: false,
  };
}
