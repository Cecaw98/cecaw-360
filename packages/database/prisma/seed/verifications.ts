// Étape 4, lot 4.1 — contre-vérifications de démonstration (§6.5, D-022, D-024).
// Données fictives : une part des rapports soumis est contre-vérifiée par un superviseur ou un
// chef d'agence (jamais l'auteur), avec des cas concordants et divergents ; quelques
// contre-visites restent à réaliser. La comparaison est calculée par la règle partagée.
import {
  type FormPayload,
  NON_COMPARABLE_FIELDS,
  THRESHOLDS,
  buildReportSnapshot,
  canonicalJson,
  compareFindings,
  counterVerificationForm,
  evaluateCoherence,
  getForm,
  needsQualification,
  payloadSchema,
  presenceOf,
} from '@cecaw/shared';
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.ts';
import { type Rng, pad, seedId } from './random.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const SEED_MARK = 'Contre-visite indépendante (données de démonstration)';

/** Plage de références réservée au seed des contre-visites (l'API part de 500000). */
const CV_REFERENCE_BASE = 400_000;

const CV_OBSERVATIONS = {
  same: [
    'Contre-visite : constat de l’agent confirmé sur place.',
    'Activité et interlocuteur conformes au rapport initial.',
  ],
  diff: [
    'Contre-visite : constat différent de celui du rapport initial sur un ou plusieurs points.',
    'Situation observée sur place différente de celle décrite ; à examiner avec l’agent.',
  ],
};

/** Valeur différente et valide pour un champ structuré (crée une divergence). */
function otherValue(
  field: { type: string; options?: readonly { value: string }[] },
  value: unknown,
  rng: Rng,
) {
  if (field.type === 'boolean') return value !== true;
  if (field.type === 'select') {
    const choices = (field.options ?? [])
      .map((o) => o.value)
      .filter((v) => v !== value && v !== 'UNKNOWN');
    return choices.length ? rng.pick(choices) : undefined;
  }
  return undefined;
}

export async function seedVerifications(
  prisma: PrismaClient,
  rng: Rng,
  anchor: Date,
  options: { rate: number; pending: number },
) {
  const cvType = await prisma.missionType.findUniqueOrThrow({
    where: { code: 'COUNTER_VERIFICATION' },
  });
  // Idempotence : contre-visites du seed déjà générées (réinitialiser la base pour les régénérer).
  if (
    await prisma.mission.count({
      where: { missionTypeId: cvType.id, description: { startsWith: SEED_MARK } },
    })
  ) {
    return { submitted: 0, pending: 0, skipped: true };
  }

  const cvForm = getForm('FORM_COUNTER_VERIFICATION', 1)!;
  const cvTemplate = await prisma.formTemplate.findUniqueOrThrow({
    where: { code_version: { code: cvForm.code, version: cvForm.version } },
  });
  const maxDistance = THRESHOLDS.MAX_GPS_DISTANCE_METERS.defaultValue;
  const th = {
    maxDistanceMeters: maxDistance,
    maxAccuracyMeters: THRESHOLDS.MAX_GPS_ACCURACY_METERS.defaultValue,
    maxReportDelayMinutes: THRESHOLDS.MAX_REPORT_DELAY_MINUTES.defaultValue,
  };

  // Contrôleurs par agence : superviseur et chef d'agence (habilités verification:execute).
  const controllers = new Map<string, string[]>();
  for (const u of await prisma.user.findMany({
    where: {
      active: true,
      agencyId: { not: null },
      roles: { some: { role: { code: { in: ['SUPERVISEUR', 'CHEF_AGENCE'] } } } },
    },
    select: { id: true, agencyId: true },
    orderBy: { employeeCode: 'asc' },
  })) {
    controllers.set(u.agencyId!, [...(controllers.get(u.agencyId!) ?? []), u.id]);
  }

  const candidates = await prisma.report.findMany({
    where: {
      status: 'SUBMITTED',
      recordedAtDevice: { lt: new Date(anchor.getTime() - 3 * DAY) },
      mission: { missionType: { domain: { not: 'CONTROL' } } },
    },
    include: {
      formTemplate: { select: { code: true } },
      mission: {
        select: {
          id: true,
          reference: true,
          agencyId: true,
          zoneId: true,
          locationId: true,
          assignedToId: true,
          targetId: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });
  const locations = new Map(
    (await prisma.location.findMany({ where: { active: true } })).map((l) => [l.id, l]),
  );
  type Loc = typeof locations extends Map<string, infer L> ? L : never;
  const firstLocationOf = new Map<string, Loc>();
  for (const l of locations.values())
    if (l.latitude !== null && !firstLocationOf.has(l.ownerId)) firstLocationOf.set(l.ownerId, l);

  const missions: Prisma.MissionCreateManyInput[] = [];
  const assignments: Prisma.MissionAssignmentCreateManyInput[] = [];
  const history: Prisma.MissionStatusHistoryCreateManyInput[] = [];
  const visits: Prisma.VisitCreateManyInput[] = [];
  const reports: Prisma.ReportCreateManyInput[] = [];
  const versions: Prisma.ReportVersionCreateManyInput[] = [];
  const cvs: Prisma.CounterVerificationCreateManyInput[] = [];
  const discrepancies: Prisma.VerificationDiscrepancyCreateManyInput[] = [];
  const verifiedReports: string[] = [];
  let seq = CV_REFERENCE_BASE;
  let submitted = 0;
  let pending = 0;

  const selected = candidates.filter(() => rng.chance(options.rate));
  // Les plus récents des sélectionnés restent « à réaliser » (contre-visites planifiées).
  const pendingIds = new Set(
    [...selected]
      .sort((a, b) => b.recordedAtDevice!.getTime() - a.recordedAtDevice!.getTime())
      .slice(0, options.pending)
      .map((r) => r.id),
  );

  for (const r of selected) {
    const o = r.mission;
    const pool = (controllers.get(o.agencyId) ?? []).filter(
      (id) => id !== r.authorId && id !== o.assignedToId,
    );
    if (pool.length === 0) continue;
    const verifierId = rng.pick(pool);
    const planner = pool[0]!;
    const controlled = getForm(r.formTemplate.code, r.formVersion);
    if (!controlled) continue;
    const def = counterVerificationForm(cvForm, controlled);
    seq += 1;
    const missionId = seedId('cv-mission', r.id);
    const cvId = seedId('counter-verification', r.id);
    const isPending = pendingIds.has(r.id);
    const plannedAt = new Date(r.recordedAtDevice!.getTime() + rng.int(1, 2) * DAY);
    const start = isPending
      ? new Date(anchor.getTime() + rng.int(0, 4) * DAY + rng.int(8, 15) * 60 * MINUTE)
      : new Date(r.recordedAtDevice!.getTime() + rng.int(2, 6) * DAY + rng.int(0, 5) * 60 * MINUTE);
    const end = new Date(start.getTime() + 60 * MINUTE);
    const reference = `MIS-${start.getUTCFullYear()}-${pad(seq, 6)}`;
    const locationId = o.locationId ?? firstLocationOf.get(o.targetId)?.id ?? null;

    const base = {
      id: missionId,
      reference,
      missionTypeId: cvType.id,
      title: `Contre-vérification ${o.reference}`,
      description: `${SEED_MARK}.`,
      agencyId: o.agencyId,
      zoneId: o.zoneId,
      targetType: 'MISSION' as const,
      targetId: o.id,
      locationId,
      assignedToId: verifierId,
      plannedById: planner,
      createdById: planner,
      parentMissionId: o.id,
      scheduledStartAt: start,
      scheduledEndAt: end,
      createdAt: plannedAt,
    };
    history.push(
      {
        id: seedId('mission-history', `${missionId}:plan`),
        missionId,
        fromStatus: null,
        toStatus: 'PLANNED',
        action: 'plan',
        reason: `Contre-vérification du rapport de la mission ${o.reference}`,
        changedById: planner,
        changedAt: plannedAt,
      },
      {
        id: seedId('mission-history', `${missionId}:assign`),
        missionId,
        fromStatus: 'PLANNED',
        toStatus: 'ASSIGNED',
        action: 'assign',
        changedById: planner,
        changedAt: plannedAt,
      },
    );
    assignments.push({
      id: seedId('assignment', missionId),
      missionId,
      agentId: verifierId,
      assignedById: planner,
      assignedAt: plannedAt,
    });

    if (isPending) {
      missions.push({ ...base, status: 'ASSIGNED' });
      cvs.push({
        id: cvId,
        originalMissionId: o.id,
        originalReportId: r.id,
        verificationMissionId: missionId,
        supervisorId: verifierId,
        status: 'DRAFT',
        createdAt: plannedAt,
      });
      pending += 1;
      continue;
    }

    // --- Constat du contrôleur : concordant (~65 %) ou divergent sur un à deux points.
    const original = (r.payloadJson ?? {}) as FormPayload;
    const divergent = rng.chance(0.35);
    const payload: FormPayload = {};
    for (const f of controlled.fields) {
      if (NON_COMPARABLE_FIELDS.includes(f.code)) continue;
      if (f.type === 'text' || f.type === 'textarea' || f.type === 'phone') continue;
      if (original[f.code] !== undefined && original[f.code] !== null)
        payload[f.code] = original[f.code];
    }
    if (divergent) {
      const structured = controlled.fields.filter(
        (f) =>
          (f.type === 'select' || f.type === 'boolean') &&
          !f.showIf &&
          payload[f.code] !== undefined &&
          !NON_COMPARABLE_FIELDS.includes(f.code),
      );
      for (const f of rng.chance(0.5) ? structured.slice(0, 1) : structured.slice(0, 2)) {
        const v = otherValue(f, payload[f.code], rng);
        if (v !== undefined) payload[f.code] = v;
      }
    }
    // Cohérence du constat : un contact effectif suppose une tentative ; champs conditionnels.
    if (payload.contactEffective === true) payload.contactAttempted = true;
    for (const f of def.fields)
      if (f.showIf && payload[f.showIf.field] !== f.showIf.equals) delete payload[f.code];
    payload.observations = rng.pick(divergent ? CV_OBSERVATIONS.diff : CV_OBSERVATIONS.same);
    payload.placeMatches = divergent && rng.chance(0.3) ? 'NO' : 'YES';
    payload.conclusion = divergent
      ? rng.pick(['PARTIALLY_CONFIRMED', 'NOT_CONFIRMED'])
      : 'CONFIRMED';
    if (!payload.visitOutcome) payload.visitOutcome = 'DONE';
    if (!payload.personMet) payload.personMet = 'CLIENT';
    const parsed = payloadSchema(def, 'submit').safeParse(payload);
    if (!parsed.success) {
      throw new Error(
        `Seed contre-vérification invalide (${o.reference}) : ${parsed.error.issues.map((i) => i.message).join(' ; ')}`,
      );
    }

    // --- Visite ponctuelle près du lieu de référence.
    const ref = locationId ? locations.get(locationId) : undefined;
    const refPoint =
      ref && ref.latitude !== null && ref.longitude !== null
        ? { latitude: ref.latitude, longitude: ref.longitude }
        : null;
    const capture = refPoint
      ? {
          latitude: rng.jitter(refPoint.latitude, 50),
          longitude: rng.jitter(refPoint.longitude, 50),
          accuracyMeters: rng.int(5, 25),
        }
      : null;
    const checkInAt = new Date(start.getTime() + rng.int(0, 20) * MINUTE);
    const checkOutAt = new Date(checkInAt.getTime() + rng.int(20, 45) * MINUTE);
    const recordedAt = new Date(checkOutAt.getTime() + rng.int(2, 25) * MINUTE);
    const receivedAt = new Date(recordedAt.getTime() + rng.int(5, 90) * 1000);
    const syncedAt = new Date(receivedAt.getTime() + rng.int(200, 2000));
    const coherence = evaluateCoherence({
      reference: refPoint
        ? { ...refPoint, verified: ref!.verificationStatus === 'VERIFIED' }
        : null,
      captures: capture ? [capture] : [],
      visitStartedAtDevice: checkInAt,
      visitEndedAtDevice: checkOutAt,
      recordedAtDevice: recordedAt,
      receivedAtServer: receivedAt,
      thresholds: th,
    });
    const visitId = seedId('visit', missionId);
    const reportId = seedId('report', missionId);
    visits.push({
      id: visitId,
      missionId,
      agentId: verifierId,
      checkInAtDevice: checkInAt,
      checkInReceivedAtServer: new Date(checkInAt.getTime() + 5000),
      checkInLatitude: capture?.latitude ?? null,
      checkInLongitude: capture?.longitude ?? null,
      checkInAccuracyMeters: capture?.accuracyMeters ?? null,
      checkInGpsUnavailableReason: capture ? null : 'POSITION_UNAVAILABLE',
      checkOutAtDevice: checkOutAt,
      checkOutReceivedAtServer: new Date(checkOutAt.getTime() + 5000),
      checkOutLatitude: capture?.latitude ?? null,
      checkOutLongitude: capture?.longitude ?? null,
      checkOutAccuracyMeters: capture?.accuracyMeters ?? null,
      checkOutGpsUnavailableReason: capture ? null : 'POSITION_UNAVAILABLE',
      visitOutcome: payload.visitOutcome as string,
      // Jamais comptée dans les populations A et C (D-019) : ce n'est pas une intervention.
      contactAttempted: false,
      contactEffective: false,
    });
    const snapshot = buildReportSnapshot({
      reportId,
      missionId,
      missionReference: reference,
      authorId: verifierId,
      formCode: cvForm.code,
      formVersion: cvForm.version,
      payload,
      visitStartedAtDevice: checkInAt,
      visitEndedAtDevice: checkOutAt,
      startedAtDevice: checkInAt,
      recordedAtDevice: recordedAt,
      receivedAtServer: receivedAt,
      checkIn: capture ? [capture.latitude, capture.longitude, capture.accuracyMeters] : null,
      checkOut: capture ? [capture.latitude, capture.longitude, capture.accuracyMeters] : null,
      coherence: { status: coherence.status, distanceMeters: coherence.distanceMeters },
    });
    const hash = sha256(canonicalJson(snapshot));
    reports.push({
      id: reportId,
      missionId,
      visitId,
      authorId: verifierId,
      formTemplateId: cvTemplate.id,
      formVersion: cvForm.version,
      status: 'SUBMITTED',
      payloadJson: payload as Prisma.InputJsonValue,
      startedAtDevice: checkInAt,
      recordedAtDevice: recordedAt,
      submittedAtServer: receivedAt,
      syncedAtServer: syncedAt,
      gpsCoherenceStatus: coherence.status,
      gpsCoherenceExplanation: coherence.explanations.join(' '),
      distanceMeters: coherence.distanceMeters,
      verificationStatus: 'REVIEWED',
      verificationReason: 'Contre-visite relue (données de démonstration)',
      immutableHash: hash,
      createdAt: checkInAt,
    });
    versions.push({
      id: seedId('report-version', `${missionId}:1`),
      reportId,
      versionNumber: 1,
      payloadJson: snapshot as Prisma.InputJsonValue,
      hash,
      kind: 'INITIAL',
      createdById: verifierId,
      createdAt: syncedAt,
    });
    const closedAt = new Date(syncedAt.getTime() + rng.int(1, 48) * 60 * MINUTE);
    missions.push({
      ...base,
      status: closedAt.getTime() < anchor.getTime() ? 'CLOSED' : 'REPORT_SUBMITTED',
      startedAt: checkInAt,
      completedAt: checkOutAt,
      ...(closedAt.getTime() < anchor.getTime() ? { closedAt } : {}),
    });
    history.push(
      {
        id: seedId('mission-history', `${missionId}:start`),
        missionId,
        fromStatus: 'ASSIGNED',
        toStatus: 'IN_PROGRESS',
        action: 'start',
        changedById: verifierId,
        changedAt: checkInAt,
      },
      {
        id: seedId('mission-history', `${missionId}:submit`),
        missionId,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'REPORT_SUBMITTED',
        action: 'submit_report',
        changedById: verifierId,
        changedAt: receivedAt,
      },
    );

    // --- Comparaison (règle partagée), qualification partielle des écarts par l'encadrement.
    const result = compareFindings({
      controlled,
      original,
      verified: payload,
      originalPresence: presenceOf(r.distanceMeters, maxDistance),
      verifiedPresence: presenceOf(coherence.distanceMeters, maxDistance),
    });
    cvs.push({
      id: cvId,
      originalMissionId: o.id,
      originalReportId: r.id,
      verificationMissionId: missionId,
      supervisorId: verifierId,
      status: 'SUBMITTED',
      findingsJson: {
        ...result,
        controlledForm: { code: controlled.code, version: controlled.version },
        computedAt: receivedAt.toISOString(),
      } as unknown as Prisma.InputJsonValue,
      performedAt: checkInAt,
      submittedAt: receivedAt,
      conclusion: payload.conclusion as string,
      createdAt: plannedAt,
    });
    for (const row of result.rows) {
      if (!row.comparable || !row.kind) continue;
      const qualified = needsQualification(row.kind) && rng.chance(0.6);
      discrepancies.push({
        id: seedId('discrepancy', `${cvId}:${row.fieldCode}`),
        counterVerificationId: cvId,
        fieldCode: row.fieldCode,
        kind: row.kind,
        originalValueJson: (row.originalValue ?? null) as Prisma.InputJsonValue,
        verifiedValueJson: (row.verifiedValue ?? null) as Prisma.InputJsonValue,
        ...(qualified
          ? {
              severity:
                row.kind === 'DIVERGENT' ? rng.pick(['MEDIUM', 'HIGH'] as const) : ('LOW' as const),
              comment: 'Écart examiné avec l’agent (données de démonstration).',
              qualifiedById: planner,
              qualifiedAt: closedAt,
            }
          : {}),
      });
    }
    verifiedReports.push(r.id);
    submitted += 1;
  }

  const chunk = async <T>(rows: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
  };
  await chunk(missions, (data) => prisma.mission.createMany({ data, skipDuplicates: true }));
  await chunk(assignments, (data) =>
    prisma.missionAssignment.createMany({ data, skipDuplicates: true }),
  );
  await chunk(history, (data) =>
    prisma.missionStatusHistory.createMany({ data, skipDuplicates: true }),
  );
  await chunk(visits, (data) => prisma.visit.createMany({ data, skipDuplicates: true }));
  await chunk(reports, (data) => prisma.report.createMany({ data, skipDuplicates: true }));
  await chunk(versions, (data) => prisma.reportVersion.createMany({ data, skipDuplicates: true }));
  await chunk(cvs, (data) => prisma.counterVerification.createMany({ data, skipDuplicates: true }));
  await chunk(discrepancies, (data) =>
    prisma.verificationDiscrepancy.createMany({ data, skipDuplicates: true }),
  );
  // Revue du rapport initial (dimension distincte de son contenu figé, D-004).
  await chunk(verifiedReports, (ids) =>
    prisma.report.updateMany({
      where: { id: { in: ids } },
      data: { verificationStatus: 'COUNTER_VERIFIED' },
    }),
  );
  return { submitted, pending, skipped: false };
}
