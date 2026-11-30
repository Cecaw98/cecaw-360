// Étape 4, lot 4.3 — portefeuille de recouvrement de démonstration (§6.6, D-006, D-012, D-019).
// Données FICTIVES, présentées comme des imports en lecture seule des systèmes bancaires.
//
// Jeu pédagogique EXACT sur le dernier snapshot (D-006), période par défaut (D-019) :
//   120 débiteurs distincts ; 75 avec au moins une intervention, dont 48 avec contact effectif
//   et 27 avec tentative seulement ; 45 sans action.
// Les débiteurs sont choisis d'abord parmi les clients visités dans la période selon leur
// situation réelle, puis complétés par des visites générées par la même fabrique que les autres
// rapports. Visites répétées et débiteurs à plusieurs crédits prouvent l'absence de double comptage.
// Les chiffres attendus ne figurent que dans les tests, demo:check et README_DEMO.md.
import { createHash } from 'node:crypto';
import { coveragePeriod, doualaDayKey } from '@cecaw/shared';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.ts';
import { AGENCIES } from './reference-data.ts';
import { type Rng, pad, seedId } from './random.ts';
import { createReportFactory } from './reports.ts';

const DAY = 86_400_000;
const MINUTE = 60_000;

/** Volumes du jeu pédagogique (D-006). */
export const RECOVERY_DESIGN = {
  population: 120,
  contacted: 48,
  attemptOnly: 27,
  withoutAction: 45,
};
/** Agence volontairement sans snapshot (cas limite D-012 : « DONNÉES NON DISPONIBLES »). */
const AGENCY_WITHOUT_SNAPSHOT = 'AG-06';
const MULTI_LOAN_DEBTORS = 20;

const classify = (dpd: number) =>
  dpd <= 30
    ? 'Retard 1 à 30 jours'
    : dpd <= 90
      ? 'Retard 31 à 90 jours'
      : 'Retard de plus de 90 jours';

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export async function seedRecovery(
  prisma: PrismaClient,
  rng: Rng,
  anchor: Date,
  options: { evidenceDays: number },
) {
  if (await prisma.debtorSnapshot.count()) return { skipped: true as const };

  const referenceDay = doualaDayKey(anchor);
  const period = coveragePeriod(referenceDay);
  const from = new Date(period.from);
  const to = new Date(period.to);
  const eligibleAgencies = new Set(
    AGENCIES.filter((a) => a.code !== AGENCY_WITHOUT_SNAPSHOT).map((a) => seedId('agency', a.code)),
  );

  const clients = await prisma.clientReference.findMany({
    select: { id: true, agencyId: true, sourceSystem: true, sourceClientId: true },
    orderBy: { sourceClientId: 'asc' },
  });
  const eligibleClients = clients.filter((c) => eligibleAgencies.has(c.agencyId));

  // --- Situation réelle des clients sur la période (mêmes règles que l'API, D-019).
  const periodReports = await prisma.report.findMany({
    where: {
      status: 'SUBMITTED',
      submittedAtServer: { gte: from, lt: to },
      mission: { targetType: 'CLIENT', missionType: { domain: 'RECOVERY' } },
    },
    select: {
      mission: { select: { targetId: true } },
      visit: { select: { contactEffective: true } },
    },
  });
  const attempted = new Set<string>();
  const contacted = new Set<string>();
  for (const r of periodReports) {
    attempted.add(r.mission.targetId);
    if (r.visit?.contactEffective) contacted.add(r.mission.targetId);
  }
  const pool = {
    contacted: shuffle(
      rng,
      eligibleClients.filter((c) => contacted.has(c.id)),
    ),
    attemptOnly: shuffle(
      rng,
      eligibleClients.filter((c) => attempted.has(c.id) && !contacted.has(c.id)),
    ),
    none: shuffle(
      rng,
      eligibleClients.filter((c) => !attempted.has(c.id)),
    ),
  };
  const D = RECOVERY_DESIGN;
  const needFresh =
    Math.max(0, D.contacted - pool.contacted.length) +
    Math.max(0, D.attemptOnly - pool.attemptOnly.length) +
    D.withoutAction;
  if (pool.none.length < needFresh) {
    throw new Error(
      `Seed recouvrement : ${pool.none.length} clients sans visite dans la période, ${needFresh} nécessaires (augmenter le nombre de clients du profil).`,
    );
  }
  const fresh = [...pool.none];
  const takeFresh = (n: number) => fresh.splice(0, n);
  const contactedDebtors = pool.contacted.slice(0, D.contacted);
  const contactTopUp = takeFresh(D.contacted - contactedDebtors.length);
  const attemptDebtors = pool.attemptOnly.slice(0, D.attemptOnly);
  const attemptTopUp = takeFresh(D.attemptOnly - attemptDebtors.length);
  const withoutAction = takeFresh(D.withoutAction);
  const debtors = [
    ...contactedDebtors,
    ...contactTopUp,
    ...attemptDebtors,
    ...attemptTopUp,
    ...withoutAction,
  ];

  // --- Visites générées : compléments de population, et visites répétées (double comptage).
  const recoveryAgent = (agencyId: string) =>
    seedId(
      'user',
      `REC-${AGENCIES.find((a) => seedId('agency', a.code) === agencyId)!.code.slice(-2)}`,
    );
  const locations = await prisma.location.findMany({
    where: { active: true },
    select: { id: true, ownerId: true },
    orderBy: { id: 'asc' },
  });
  const locationOf = new Map<string, string>();
  for (const l of locations) if (!locationOf.has(l.ownerId)) locationOf.set(l.ownerId, l.id);
  const visitsToGenerate: { client: (typeof clients)[number]; contact: boolean }[] = [
    ...contactTopUp.map((client) => ({ client, contact: true })),
    ...attemptTopUp.map((client) => ({ client, contact: false })),
    // Visites supplémentaires chez des débiteurs déjà couverts : n'ajoutent rien à A ni à C.
    ...[...contactedDebtors, ...contactTopUp]
      .slice(0, 6)
      .map((client) => ({ client, contact: false })),
    ...[...attemptDebtors, ...attemptTopUp]
      .slice(0, 4)
      .map((client) => ({ client, contact: false })),
  ];
  const missions: Prisma.MissionCreateManyInput[] = [];
  const history: Prisma.MissionStatusHistoryCreateManyInput[] = [];
  const assignments: Prisma.MissionAssignmentCreateManyInput[] = [];
  const forced = new Map<string, boolean>();
  let seq = 300_000;
  for (const [i, v] of visitsToGenerate.entries()) {
    seq += 1;
    const id = seedId('recovery-mission', `${v.client.id}:${i}`);
    const agentId = recoveryAgent(v.client.agencyId);
    const supervisorId = seedId(
      'user',
      `SUP-${AGENCIES.find((a) => seedId('agency', a.code) === v.client.agencyId)!.code.slice(-2)}`,
    );
    // Visite réalisée entre 2 et 25 jours avant l'ancre, en journée (Douala).
    const day = new Date(anchor.getTime() - rng.int(2, 25) * DAY);
    const start = new Date(day.getTime() + rng.int(8, 15) * 60 * MINUTE - 60 * MINUTE);
    const end = new Date(start.getTime() + 60 * MINUTE);
    const startedAt = new Date(start.getTime() + rng.int(0, 20) * MINUTE);
    const completedAt = new Date(startedAt.getTime() + rng.int(15, 45) * MINUTE);
    missions.push({
      id,
      reference: `MIS-${start.getUTCFullYear()}-${pad(seq, 6)}`,
      missionTypeId: seedId('mission-type', 'RECOVERY_VISIT'),
      title: 'Visite de recouvrement — relance du débiteur',
      description: 'Mission planifiée par l’agence (données de démonstration).',
      agencyId: v.client.agencyId,
      targetType: 'CLIENT',
      targetId: v.client.id,
      locationId: locationOf.get(v.client.id) ?? null,
      assignedToId: agentId,
      plannedById: supervisorId,
      createdById: supervisorId,
      scheduledStartAt: start,
      scheduledEndAt: end,
      status: 'CLOSED',
      startedAt,
      completedAt,
      closedAt: new Date(completedAt.getTime() + 60 * MINUTE),
      createdAt: new Date(start.getTime() - 2 * DAY),
    });
    const h = (
      k: string,
      fromS: Prisma.MissionStatusHistoryCreateManyInput['fromStatus'],
      toS: Prisma.MissionStatusHistoryCreateManyInput['toStatus'],
      action: string,
      at: Date,
      by: string,
    ) =>
      history.push({
        id: seedId('mission-history', `${id}:${k}`),
        missionId: id,
        fromStatus: fromS,
        toStatus: toS,
        action,
        changedById: by,
        changedAt: at,
      });
    h('plan', null, 'PLANNED', 'plan', new Date(start.getTime() - 2 * DAY), supervisorId);
    h(
      'assign',
      'PLANNED',
      'ASSIGNED',
      'assign',
      new Date(start.getTime() - 2 * DAY + MINUTE),
      supervisorId,
    );
    h('start', 'ASSIGNED', 'IN_PROGRESS', 'start', startedAt, agentId);
    h('submit', 'IN_PROGRESS', 'REPORT_SUBMITTED', 'submit_report', completedAt, agentId);
    h(
      'close',
      'REPORT_SUBMITTED',
      'CLOSED',
      'close',
      new Date(completedAt.getTime() + 60 * MINUTE),
      agentId,
    );
    assignments.push({
      id: seedId('assignment', id),
      missionId: id,
      agentId,
      assignedById: supervisorId,
      assignedAt: new Date(start.getTime() - 2 * DAY + MINUTE),
    });
    forced.set(id, v.contact);
  }

  // Scénario 4 (D-023) : visites du jour chez des débiteurs déjà couverts, à réaliser en direct.
  for (const [i, client] of contactedDebtors
    .filter((c) => c.agencyId === seedId('agency', 'AG-01'))
    .slice(0, 2)
    .entries()) {
    seq += 1;
    const id = seedId('recovery-mission', `scenario4:${i}`);
    const start = new Date(anchor.getTime() + (9 + i * 2) * 60 * MINUTE - 60 * MINUTE);
    missions.push({
      id,
      reference: `MIS-${start.getUTCFullYear()}-${pad(seq, 6)}`,
      missionTypeId: seedId('mission-type', 'RECOVERY_VISIT'),
      title: 'Visite de recouvrement — suivi d’un débiteur déjà contacté',
      description: 'Mission planifiée par l’agence (données de démonstration).',
      agencyId: client.agencyId,
      targetType: 'CLIENT',
      targetId: client.id,
      locationId: locationOf.get(client.id) ?? null,
      assignedToId: seedId('user', 'REC-01'),
      plannedById: seedId('user', 'SUP-01'),
      createdById: seedId('user', 'SUP-01'),
      scheduledStartAt: start,
      scheduledEndAt: new Date(start.getTime() + 60 * MINUTE),
      status: 'ASSIGNED',
      createdAt: new Date(anchor.getTime() - DAY),
    });
    history.push(
      {
        id: seedId('mission-history', `${id}:plan`),
        missionId: id,
        fromStatus: null,
        toStatus: 'PLANNED',
        action: 'plan',
        changedById: seedId('user', 'SUP-01'),
        changedAt: new Date(anchor.getTime() - DAY),
      },
      {
        id: seedId('mission-history', `${id}:assign`),
        missionId: id,
        fromStatus: 'PLANNED',
        toStatus: 'ASSIGNED',
        action: 'assign',
        changedById: seedId('user', 'SUP-01'),
        changedAt: new Date(anchor.getTime() - DAY + MINUTE),
      },
    );
    assignments.push({
      id: seedId('assignment', id),
      missionId: id,
      agentId: seedId('user', 'REC-01'),
      assignedById: seedId('user', 'SUP-01'),
      assignedAt: new Date(anchor.getTime() - DAY + MINUTE),
    });
  }
  await prisma.mission.createMany({ data: missions, skipDuplicates: true });
  await prisma.missionStatusHistory.createMany({ data: history, skipDuplicates: true });
  await prisma.missionAssignment.createMany({ data: assignments, skipDuplicates: true });
  const generated = await prisma.mission.findMany({
    where: { id: { in: [...forced.keys()] } },
    include: { missionType: true },
    orderBy: { reference: 'asc' },
  });
  const factory = await createReportFactory(prisma, anchor, options);
  for (const m of generated)
    await factory.add(m, rng, { contactEffective: forced.get(m.id)!, promise: false });
  await factory.flush();

  // --- Imports fictifs : lot d'import, crédits, snapshots mensuels (D-012).
  const snapshotDates = Array.from({ length: 6 }, (_, k) => {
    const d = new Date(anchor.getTime() - DAY);
    d.setUTCMonth(d.getUTCMonth() - k);
    return d.toISOString().slice(0, 10);
  });
  const batches = new Map<string, string>();
  for (const date of snapshotDates) {
    const id = seedId('import-batch', `debtors:${date}`);
    batches.set(date, id);
    await prisma.importBatch.upsert({
      where: { id },
      create: {
        id,
        sourceSystem: 'CLOUDBANK',
        entityType: 'DEBTOR_SNAPSHOT',
        filename: `impayes-fictifs-${date}.csv`,
        checksum: createHash('sha256').update(`demo-debtors-${date}`).digest('hex'),
        snapshotDate: new Date(`${date}T00:00:00Z`),
        startedAt: new Date(`${date}T20:00:00Z`),
        finishedAt: new Date(`${date}T20:05:00Z`),
        status: 'COMPLETED',
      },
      update: {},
    });
  }
  const latest = snapshotDates[0]!;
  const latestBatch = batches.get(latest)!;

  // Crédits : chaque débiteur courant en a un, 20 en ont deux ; d'autres clients ont des crédits
  // sains ou des impayés passés (anciens snapshots), pour des tendances réalistes.
  const loans: Prisma.LoanReferenceCreateManyInput[] = [];
  const loansOf = new Map<string, string[]>();
  let loanSeq = 0;
  const addLoan = (c: (typeof clients)[number], dpd: number, overdue: boolean) => {
    loanSeq += 1;
    const id = seedId('loan', `${c.id}:${loanSeq}`);
    loans.push({
      id,
      clientId: c.id,
      sourceSystem: c.sourceSystem,
      sourceLoanId: `${c.sourceSystem === 'AUXOBANK' ? 'AXL' : 'CBL'}-DEMO-${pad(loanSeq, 6)}`,
      agencyId: c.agencyId,
      outstandingBalance: String(rng.int(40, 400) * 5000),
      loanStatus: overdue ? 'IMPAYE' : 'SAIN',
      daysPastDue: overdue ? dpd : 0,
      snapshotAt: new Date(`${latest}T00:00:00Z`),
      importBatchId: latestBatch,
    });
    loansOf.set(c.id, [...(loansOf.get(c.id) ?? []), id]);
    return id;
  };
  const multi = new Set(
    shuffle(rng, debtors)
      .slice(0, MULTI_LOAN_DEBTORS)
      .map((d) => d.id),
  );
  for (const d of debtors) {
    addLoan(d, rng.int(1, 180), true);
    if (multi.has(d.id)) addLoan(d, rng.int(1, 120), true);
  }
  const debtorIds = new Set(debtors.map((d) => d.id));
  const others = shuffle(
    rng,
    eligibleClients.filter((c) => !debtorIds.has(c.id)),
  );
  const pastDebtors = others.slice(0, Math.min(40, others.length));
  for (const c of pastDebtors) addLoan(c, 0, false);
  for (const c of others.slice(pastDebtors.length, pastDebtors.length + 80)) addLoan(c, 0, false);
  await prisma.loanReference.createMany({ data: loans, skipDuplicates: true });

  const snapshots: Prisma.DebtorSnapshotCreateManyInput[] = [];
  const loanById = new Map(loans.map((l) => [l.id!, l]));
  const snap = (date: string, clientId: string, loanId: string, dpd: number) => {
    const l = loanById.get(loanId)!;
    snapshots.push({
      id: seedId('debtor-snapshot', `${date}:${loanId}`),
      snapshotDate: new Date(`${date}T00:00:00Z`),
      clientId,
      loanId,
      agencyId: l.agencyId,
      overdueAmount: String(rng.int(5, 180) * 5000),
      daysPastDue: dpd,
      classification: classify(dpd),
      sourceSystem: l.sourceSystem,
      importBatchId: batches.get(date)!,
    });
  };
  // Dernier arrêté : exactement les 120 débiteurs du jeu pédagogique.
  for (const d of debtors)
    for (const loanId of loansOf.get(d.id)!)
      snap(latest, d.id, loanId, loanById.get(loanId)!.daysPastDue!);
  // Arrêtés antérieurs : une partie des débiteurs actuels et d'anciens débiteurs régularisés.
  for (const [k, date] of snapshotDates.slice(1).entries()) {
    const keep = shuffle(rng, debtors).slice(0, 70 + rng.int(0, 30));
    const past = pastDebtors.slice(0, 10 + k * 5);
    for (const d of [...keep, ...past]) {
      const loanId = loansOf.get(d.id)![0]!;
      snap(
        date,
        d.id,
        loanId,
        Math.max(
          1,
          (loanById.get(loanId)!.daysPastDue || rng.int(5, 60)) - (k + 1) * 30 + rng.int(0, 20),
        ),
      );
    }
  }
  await prisma.debtorSnapshot.createMany({ data: snapshots, skipDuplicates: true });
  for (const id of batches.values())
    await prisma.importBatch.update({
      where: { id },
      data: { importedCount: snapshots.filter((s) => s.importBatchId === id).length },
    });

  // --- Promesses (F-019, D-002) : issues des rapports de recouvrement qui en déclarent une.
  const promiseReports = await prisma.report.findMany({
    where: {
      status: 'SUBMITTED',
      mission: { targetType: 'CLIENT', missionType: { domain: 'RECOVERY' } },
      payloadJson: { path: ['promiseMade'], equals: true },
    },
    include: { mission: { select: { id: true, agencyId: true, targetId: true } } },
    orderBy: { id: 'asc' },
  });
  const verifierFor = (agencyId: string, recorder: string) => {
    const rec = recoveryAgent(agencyId);
    return rec !== recorder ? rec : seedId('user', 'CTL-01');
  };
  const promises: Prisma.PaymentPromiseCreateManyInput[] = [];
  let promiseSeq = 0;
  const anchorDay = referenceDay;
  for (const r of promiseReports) {
    const p = r.payloadJson as { promiseAmount?: string; promiseDate?: string };
    if (!p.promiseAmount || !p.promiseDate) continue;
    promiseSeq += 1;
    const createdAt = r.submittedAtServer ?? r.createdAt;
    const row: Prisma.PaymentPromiseCreateManyInput = {
      id: seedId('promise', r.mission.id),
      reference: `PRO-${createdAt.getUTCFullYear()}-${pad(promiseSeq, 6)}`,
      debtorClientId: r.mission.targetId,
      loanId: loansOf.get(r.mission.targetId)?.[0] ?? null,
      agencyId: r.mission.agencyId,
      sourceMissionId: r.mission.id,
      recordedById: r.authorId,
      declaredAmount: p.promiseAmount,
      promisedDate: new Date(`${p.promiseDate}T00:00:00Z`),
      createdAt,
    };
    // Promesses échues depuis plus de 2 jours : 60 % vérifiées par un tiers, avec une source.
    const overdueDays =
      (Date.parse(`${anchorDay}T00:00:00Z`) - Date.parse(`${p.promiseDate}T00:00:00Z`)) / DAY;
    if (overdueDays > 2 && rng.chance(0.6)) {
      const roll = rng.next();
      const outcome =
        roll < 0.45
          ? 'HONORED'
          : roll < 0.7
            ? 'PARTIALLY_HONORED'
            : roll < 0.95
              ? 'NOT_HONORED'
              : 'DISPUTED';
      const declared = Number(p.promiseAmount);
      const verifiedAmount =
        outcome === 'HONORED'
          ? p.promiseAmount
          : outcome === 'PARTIALLY_HONORED'
            ? String(Math.max(5000, Math.round((declared * rng.int(20, 80)) / 100 / 5000) * 5000))
            : outcome === 'NOT_HONORED'
              ? '0'
              : String(rng.int(0, 4) * 5000);
      const verifiedDay = new Date(
        Math.min(
          Date.parse(`${p.promiseDate}T12:00:00Z`) + rng.int(1, 2) * DAY,
          anchor.getTime() - DAY,
        ),
      );
      Object.assign(row, {
        verificationOutcome: outcome,
        verifiedPaymentAmount:
          outcome === 'PARTIALLY_HONORED' && Number(verifiedAmount) >= declared
            ? '0'
            : verifiedAmount,
        verifiedAt: verifiedDay,
        verifiedById: verifierFor(r.mission.agencyId, r.authorId),
        verificationSource: `Relevé de compte fictif n° RLV-${pad(promiseSeq, 6)}`,
        verificationComment:
          outcome === 'DISPUTED'
            ? 'Le débiteur conteste le montant (données de démonstration).'
            : null,
      });
      if (outcome === 'PARTIALLY_HONORED' && Number(verifiedAmount) >= declared) {
        row.verificationOutcome = 'NOT_HONORED';
      }
    }
    promises.push(row);
  }
  await prisma.paymentPromise.createMany({ data: promises, skipDuplicates: true });

  return {
    skipped: false as const,
    snapshotDate: latest,
    debtors: debtors.length,
    loans: loans.length,
    snapshots: snapshots.length,
    generatedVisits: generated.length,
    promises: promises.length,
    verifiedPromises: promises.filter((p) => p.verificationOutcome).length,
  };
}
