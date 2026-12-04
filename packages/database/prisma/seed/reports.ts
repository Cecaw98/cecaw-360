// Seed — étape 3 : formulaires, visites et rapports des missions réalisées, missions en cours,
// brouillons, addenda et photos fictives (§6.5, D-012). Les empreintes sont calculées avec les
// fonctions partagées (buildReportSnapshot + canonicalJson) : elles sont vérifiables par l'API.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import {
  ALL_FORMS,
  type FormDefinition,
  MISSION_TYPES,
  THRESHOLDS,
  buildReportSnapshot,
  canonicalJson,
  evaluateCoherence,
  getForm,
  latestForm,
  serializableDefinition,
} from '@cecaw/shared';
import { findRepoRoot } from '../../src/env.ts';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.ts';
import { fictivePhoto } from './images.ts';
import { type Rng, seedId } from './random.ts';

const MINUTE = 60_000;
const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

export async function seedFormTemplates(prisma: PrismaClient) {
  const latestVersions = new Map(
    MISSION_TYPES.map((type) => [type.formCode, latestForm(type.formCode)!.version]),
  );
  for (const f of ALL_FORMS) {
    await prisma.formTemplate.upsert({
      where: { code_version: { code: f.code, version: f.version } },
      create: {
        id: seedId('form', `${f.code}:v${f.version}`),
        code: f.code,
        name: f.name,
        version: f.version,
        schemaJson: serializableDefinition(f) as unknown as Prisma.InputJsonValue,
        active: f.version === latestVersions.get(f.code),
      },
      update: { active: f.version === latestVersions.get(f.code) }, // une version publiée n'est jamais modifiée
    });
  }
  for (const t of MISSION_TYPES) {
    await prisma.missionType.update({
      where: { code: t.code },
      data: {
        formTemplateId: (
          await prisma.formTemplate.findUniqueOrThrow({
            where: { code_version: { code: t.formCode, version: latestForm(t.formCode)!.version } },
          })
        ).id,
      },
    });
  }
}

const OBSERVATIONS = [
  'Visite effectuée sur le lieu d’activité. Échanges cordiaux, documents présentés.',
  'Activité en fonctionnement au moment de la visite, clientèle présente.',
  'Situation conforme aux informations du dossier.',
  'Le client a demandé un délai supplémentaire pour réunir les justificatifs.',
  'Local fermé à l’arrivée, échange avec un voisin qui confirme l’activité.',
];

/** Payload plausible et VALIDE pour la soumission, généré à partir des champs du formulaire. */
function fakePayload(
  def: FormDefinition,
  rng: Rng,
  opts: { contactEffective?: boolean; promise?: boolean; anchor: Date; recordedAt?: Date },
) {
  const p: Record<string, unknown> = {};
  for (const f of def.fields) {
    switch (f.code) {
      case 'visitOutcome':
        p[f.code] =
          opts.contactEffective === false
            ? rng.pick(['ABSENT', 'REFUSED'])
            : rng.chance(0.9)
              ? 'DONE'
              : 'PARTIAL';
        continue;
      case 'personMet':
        p[f.code] =
          opts.contactEffective === false
            ? rng.pick(['NEIGHBOUR', 'NOBODY'])
            : rng.pick(['CLIENT', 'CLIENT', 'EMPLOYEE', 'RELATIVE']);
        continue;
      case 'observations':
        p[f.code] = rng.pick(OBSERVATIONS);
        continue;
      case 'contactAttempted':
        p[f.code] = true;
        continue;
      case 'contactEffective':
        p[f.code] = opts.contactEffective === true;
        continue;
      case 'promiseMade':
        if (opts.contactEffective) p[f.code] = opts.promise === true;
        continue;
      case 'promiseAmount':
        if (opts.promise) p[f.code] = String(rng.int(2, 40) * 5000);
        continue;
      case 'promiseDate':
        if (opts.promise)
          // Date promise quelques jours après la visite (jamais avant la saisie).
          p[f.code] = new Date(
            (opts.recordedAt ?? opts.anchor).getTime() + rng.int(2, 20) * 86_400_000,
          )
            .toISOString()
            .slice(0, 10);
        continue;
    }
    if (f.showIf && p[f.showIf.field] !== f.showIf.equals) continue;
    if (!f.required && rng.chance(0.4)) continue;
    switch (f.type) {
      case 'text':
      case 'phone':
        p[f.code] = f.code === 'activity' ? 'Commerce de vivres' : 'Renseigné sur place';
        break;
      case 'textarea':
        p[f.code] = rng.pick(OBSERVATIONS);
        break;
      case 'number':
        p[f.code] = rng.int(f.min ?? 0, Math.min(f.max ?? 20, 20));
        break;
      case 'decimal':
        p[f.code] = String(rng.int(5, 300) * 5000);
        break;
      case 'date':
        // Dates « à venir » du formulaire (ex. échéance d'action) : à partir de la saisie.
        p[f.code] = new Date(
          (opts.recordedAt ?? opts.anchor).getTime() + rng.int(1, 20) * 86_400_000,
        )
          .toISOString()
          .slice(0, 10);
        break;
      case 'select':
        p[f.code] = rng.pick(f.options!.map((o) => o.value));
        break;
      case 'multiselect':
        p[f.code] = [f.options![0]!.value];
        break;
      case 'boolean':
        p[f.code] = rng.chance(0.75);
        break;
    }
  }
  return p;
}

type GpsScenario = 'ON_SITE' | 'NO_GPS' | 'INACCURATE' | 'OFF_SITE';

export type SeedDoneMission = Prisma.MissionGetPayload<{ include: { missionType: true } }>;

/**
 * Fabrique de rapports soumis (visite, rapport figé et haché, version, addendum, photo).
 * Réutilisée par le jeu de recouvrement (lot 4.3) pour générer des visites au résultat imposé.
 */
export async function createReportFactory(
  prisma: PrismaClient,
  anchor: Date,
  options: { evidenceDays: number },
) {
  const templates = new Map(
    (await prisma.formTemplate.findMany()).map((t) => [`${t.code}:${t.version}`, t.id]),
  );
  const locations = await prisma.location.findMany({ where: { active: true } });
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const firstLocationOf = new Map<string, (typeof locations)[number]>();
  for (const l of locations)
    if (l.latitude !== null && !firstLocationOf.has(l.ownerId)) firstLocationOf.set(l.ownerId, l);
  const agencies = new Map((await prisma.agency.findMany()).map((a) => [a.id, a]));

  const th = {
    maxDistanceMeters: THRESHOLDS.MAX_GPS_DISTANCE_METERS.defaultValue,
    maxAccuracyMeters: THRESHOLDS.MAX_GPS_ACCURACY_METERS.defaultValue,
    maxReportDelayMinutes: THRESHOLDS.MAX_REPORT_DELAY_MINUTES.defaultValue,
  };
  const storageRoot = (() => {
    const dir = process.env.EVIDENCE_STORAGE_DIR ?? './storage/evidence';
    return isAbsolute(dir) ? dir : resolve(findRepoRoot(), dir);
  })();
  const evidenceFrom = anchor.getTime() - options.evidenceDays * 86_400_000;

  const visits: Prisma.VisitCreateManyInput[] = [];
  const reports: Prisma.ReportCreateManyInput[] = [];
  const versions: Prisma.ReportVersionCreateManyInput[] = [];
  const addenda: Prisma.ReportAddendumCreateManyInput[] = [];
  const evidence: Prisma.EvidenceCreateManyInput[] = [];
  let photoIndex = 0;

  async function add(
    m: SeedDoneMission,
    rng: Rng,
    forced: { contactEffective?: boolean; promise?: boolean } = {},
  ) {
    const typeDef = MISSION_TYPES.find((t) => t.code === m.missionType.code)!;
    const def = getForm(typeDef.formCode, 1)!;
    const agentId = m.assignedToId!;
    const agency = agencies.get(m.agencyId)!;
    const reference =
      (m.locationId ? locationById.get(m.locationId) : undefined) ??
      firstLocationOf.get(m.targetId);
    const refPoint =
      reference?.latitude !== null &&
      reference?.latitude !== undefined &&
      reference.longitude !== null
        ? { latitude: reference.latitude, longitude: reference.longitude }
        : { latitude: agency.latitude!, longitude: agency.longitude! };

    // Scénario GPS (§6.5) : majorité sur place, et des cas sans GPS, imprécis, hors lieu.
    const roll = rng.next();
    const scenario: GpsScenario =
      roll < 0.08 ? 'NO_GPS' : roll < 0.15 ? 'INACCURATE' : roll < 0.21 ? 'OFF_SITE' : 'ON_SITE';
    const capture = (spreadM: number, acc: [number, number]) => ({
      latitude: rng.jitter(refPoint.latitude, spreadM),
      longitude: rng.jitter(refPoint.longitude, spreadM),
      accuracyMeters: rng.int(acc[0], acc[1]),
    });
    const checkIn =
      scenario === 'NO_GPS'
        ? null
        : scenario === 'INACCURATE'
          ? capture(60, [80, 300])
          : scenario === 'OFF_SITE'
            ? capture(2500, [5, 30])
            : capture(60, [5, 35]);
    const checkOut =
      scenario === 'NO_GPS' || !checkIn
        ? null
        : { ...checkIn, accuracyMeters: checkIn.accuracyMeters + rng.int(0, 10) };

    const checkInAt = m.startedAt!;
    const checkOutAt = m.completedAt!;
    // Délai de saisie : en général rapide, parfois au-delà du seuil (rapports tardifs, K10).
    const recordedAt = new Date(
      checkOutAt.getTime() + (rng.chance(0.12) ? rng.int(70, 360) : rng.int(2, 45)) * MINUTE,
    );
    const offline = rng.chance(0.15);
    const receivedAt = new Date(
      recordedAt.getTime() +
        (offline ? rng.int(60, 600) : rng.int(0, 3)) * MINUTE +
        rng.int(1, 50) * 1000,
    );
    const syncedAt = new Date(receivedAt.getTime() + rng.int(200, 2000));

    const isRecovery = typeDef.domain === 'RECOVERY';
    const rolledContact = isRecovery ? rng.chance(0.65) : undefined;
    const contactEffective =
      isRecovery && forced.contactEffective !== undefined ? forced.contactEffective : rolledContact;
    const payload = fakePayload(def, rng, {
      contactEffective,
      promise: contactEffective ? (forced.promise ?? rng.chance(0.4)) : false,
      anchor,
      recordedAt,
    });

    const coherence = evaluateCoherence({
      reference:
        reference?.latitude !== null &&
        reference?.latitude !== undefined &&
        reference.longitude !== null
          ? { ...refPoint, verified: reference.verificationStatus === 'VERIFIED' }
          : null,
      captures: [checkIn, checkOut].filter((c): c is NonNullable<typeof c> => c !== null),
      visitStartedAtDevice: checkInAt,
      visitEndedAtDevice: checkOutAt,
      recordedAtDevice: recordedAt,
      receivedAtServer: receivedAt,
      thresholds: th,
    });

    const visitId = seedId('visit', m.id);
    const reportId = seedId('report', m.id);
    visits.push({
      id: visitId,
      missionId: m.id,
      agentId,
      checkInAtDevice: checkInAt,
      checkInReceivedAtServer: offline
        ? receivedAt
        : new Date(checkInAt.getTime() + rng.int(1, 30) * 1000),
      checkInLatitude: checkIn?.latitude ?? null,
      checkInLongitude: checkIn?.longitude ?? null,
      checkInAccuracyMeters: checkIn?.accuracyMeters ?? null,
      checkInGpsUnavailableReason: checkIn
        ? null
        : rng.pick(['PERMISSION_DENIED', 'POSITION_UNAVAILABLE', 'TIMEOUT']),
      checkOutAtDevice: checkOutAt,
      checkOutReceivedAtServer: offline
        ? receivedAt
        : new Date(checkOutAt.getTime() + rng.int(1, 30) * 1000),
      checkOutLatitude: checkOut?.latitude ?? null,
      checkOutLongitude: checkOut?.longitude ?? null,
      checkOutAccuracyMeters: checkOut?.accuracyMeters ?? null,
      checkOutGpsUnavailableReason: checkOut ? null : 'POSITION_UNAVAILABLE',
      offlineFlag: offline,
      visitOutcome: payload.visitOutcome as string,
      contactAttempted: isRecovery ? true : false,
      contactEffective: contactEffective === true,
    });

    const snapshot = buildReportSnapshot({
      reportId,
      missionId: m.id,
      missionReference: m.reference,
      authorId: agentId,
      formCode: def.code,
      formVersion: def.version,
      payload,
      visitStartedAtDevice: checkInAt,
      visitEndedAtDevice: checkOutAt,
      startedAtDevice: checkInAt,
      recordedAtDevice: recordedAt,
      receivedAtServer: receivedAt,
      checkIn: checkIn ? [checkIn.latitude, checkIn.longitude, checkIn.accuracyMeters] : null,
      checkOut: checkOut ? [checkOut.latitude, checkOut.longitude, checkOut.accuracyMeters] : null,
      coherence: { status: coherence.status, distanceMeters: coherence.distanceMeters },
    });
    const hash = sha256(canonicalJson(snapshot));
    const reviewed = m.status === 'CLOSED' && m.missionType.requiresSupervisorReview;
    reports.push({
      id: reportId,
      missionId: m.id,
      visitId,
      authorId: agentId,
      formTemplateId: templates.get(`${def.code}:${def.version}`)!,
      formVersion: def.version,
      status: 'SUBMITTED',
      payloadJson: payload as Prisma.InputJsonValue,
      startedAtDevice: checkInAt,
      recordedAtDevice: recordedAt,
      submittedAtServer: receivedAt,
      syncedAtServer: syncedAt,
      offlineFlag: offline,
      gpsCoherenceStatus: coherence.status,
      gpsCoherenceExplanation: coherence.explanations.join(' '),
      distanceMeters: coherence.distanceMeters,
      verificationStatus: reviewed ? 'REVIEWED' : 'NOT_REVIEWED',
      verificationReason: reviewed ? 'Rapport relu par l’encadrement' : null,
      immutableHash: hash,
      createdAt: checkInAt,
    });
    versions.push({
      id: seedId('report-version', `${m.id}:1`),
      reportId,
      versionNumber: 1,
      payloadJson: snapshot as Prisma.InputJsonValue,
      hash,
      kind: 'INITIAL',
      createdById: agentId,
      createdAt: syncedAt,
    });

    // Addendum (~1 %) : correction motivée, version chaînée.
    if (rng.chance(0.01)) {
      const addendumId = seedId('addendum', m.id);
      const changes = {
        observations: `${payload.observations as string} Précision : le client a fourni son justificatif le lendemain.`,
      };
      const reason = 'Complément d’information reçu après la visite';
      const vPayload = { addendumId, reason, changes, previousHash: hash };
      const at = new Date(syncedAt.getTime() + rng.int(1, 3) * 86_400_000);
      addenda.push({
        id: addendumId,
        reportId,
        authorId: agentId,
        reason,
        changesJson: changes,
        createdAt: at,
      });
      versions.push({
        id: seedId('report-version', `${m.id}:2`),
        reportId,
        versionNumber: 2,
        payloadJson: vPayload as Prisma.InputJsonValue,
        hash: sha256(canonicalJson(vPayload)),
        kind: 'ADDENDUM',
        createdById: agentId,
        createdAt: at,
      });
    }

    // Photos fictives : types qui l'exigent, sur la période récente (stockage privé).
    if (typeDef.requiresPhoto && checkInAt.getTime() >= evidenceFrom) {
      const data = fictivePhoto(photoIndex++);
      const storageKey = `seed/${m.id}.png`;
      const path = resolve(storageRoot, storageKey);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
      evidence.push({
        id: seedId('evidence', m.id),
        reportId,
        visitId,
        evidenceType: 'PHOTO',
        storageKey,
        originalFileName: `photo-fictive-${m.reference}.png`,
        mimeType: 'image/png',
        sizeBytes: data.length,
        sha256: sha256(data),
        capturedAtDevice: new Date(checkInAt.getTime() + 10 * MINUTE),
        uploadedAtServer: receivedAt,
        latitude: checkIn?.latitude ?? null,
        longitude: checkIn?.longitude ?? null,
        accuracyMeters: checkIn?.accuracyMeters ?? null,
        uploadedById: agentId,
      });
    }
  }

  const chunk = async <T>(rows: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
  };
  /** Insère ce qui a été construit (utilisé hors de seedReports). */
  async function flush() {
    await chunk(visits, (data) => prisma.visit.createMany({ data, skipDuplicates: true }));
    await chunk(reports, (data) => prisma.report.createMany({ data, skipDuplicates: true }));
    await chunk(versions, (data) =>
      prisma.reportVersion.createMany({ data, skipDuplicates: true }),
    );
    await chunk(addenda, (data) =>
      prisma.reportAddendum.createMany({ data, skipDuplicates: true }),
    );
    await chunk(evidence, (data) => prisma.evidence.createMany({ data, skipDuplicates: true }));
  }
  return { add, flush, visits, reports, versions, addenda, evidence, templates, agencies };
}

export async function seedReports(
  prisma: PrismaClient,
  rng: Rng,
  anchor: Date,
  options: { evidenceDays: number },
) {
  const done = await prisma.mission.findMany({
    where: {
      status: { in: ['REPORT_SUBMITTED', 'CLOSED'] },
      startedAt: { not: null },
      completedAt: { not: null },
      assignedToId: { not: null },
    },
    include: { missionType: true },
    orderBy: { reference: 'asc' },
  });
  if (done.length === 0) return { reports: 0, skipped: true };
  if (
    await prisma.visit.findUnique({
      where: { id: seedId('visit', done[0]!.id) },
      select: { id: true },
    })
  ) {
    return { reports: 0, skipped: true };
  }

  const factory = await createReportFactory(prisma, anchor, options);
  const { visits, reports, versions, addenda, evidence, templates, agencies } = factory;
  for (const m of done) await factory.add(m, rng);

  // Missions du jour déjà démarrées (IN_PROGRESS) avec un brouillon partiel.
  const startOfDay = anchor;
  const todays = await prisma.mission.findMany({
    where: {
      status: { in: ['ASSIGNED', 'ACCEPTED'] },
      assignedToId: { not: null },
      scheduledStartAt: { gte: startOfDay, lt: new Date(startOfDay.getTime() + 11 * 60 * MINUTE) },
    },
    include: { missionType: true },
    orderBy: { reference: 'asc' },
  });
  const started = todays.filter(() => rng.chance(0.4));
  const history: Prisma.MissionStatusHistoryCreateManyInput[] = [];
  for (const m of started) {
    const typeDef = MISSION_TYPES.find((t) => t.code === m.missionType.code)!;
    const def = getForm(typeDef.formCode, 1)!;
    const agency = agencies.get(m.agencyId)!;
    const checkInAt = new Date(m.scheduledStartAt!.getTime() + rng.int(0, 20) * MINUTE);
    const visitId = seedId('visit', m.id);
    visits.push({
      id: visitId,
      missionId: m.id,
      agentId: m.assignedToId!,
      checkInAtDevice: checkInAt,
      checkInReceivedAtServer: new Date(checkInAt.getTime() + 5000),
      checkInLatitude: rng.jitter(agency.latitude!, 2000),
      checkInLongitude: rng.jitter(agency.longitude!, 2000),
      checkInAccuracyMeters: rng.int(5, 30),
    });
    reports.push({
      id: seedId('report', m.id),
      missionId: m.id,
      visitId,
      authorId: m.assignedToId!,
      formTemplateId: templates.get(`${def.code}:${def.version}`)!,
      formVersion: def.version,
      status: 'DRAFT',
      payloadJson: { observations: 'Saisie en cours sur place.' },
      startedAtDevice: checkInAt,
      createdAt: checkInAt,
    });
    history.push({
      id: seedId('mission-history', `${m.id}:start`),
      missionId: m.id,
      fromStatus: m.status,
      toStatus: 'IN_PROGRESS',
      action: 'start',
      changedById: m.assignedToId!,
      changedAt: checkInAt,
    });
  }

  const chunk = async <T>(rows: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
  };
  await chunk(visits, (data) => prisma.visit.createMany({ data, skipDuplicates: true }));
  await chunk(reports, (data) => prisma.report.createMany({ data, skipDuplicates: true }));
  await chunk(versions, (data) => prisma.reportVersion.createMany({ data, skipDuplicates: true }));
  await chunk(addenda, (data) => prisma.reportAddendum.createMany({ data, skipDuplicates: true }));
  await chunk(evidence, (data) => prisma.evidence.createMany({ data, skipDuplicates: true }));
  await chunk(history, (data) =>
    prisma.missionStatusHistory.createMany({ data, skipDuplicates: true }),
  );
  for (const m of started) {
    await prisma.mission.update({
      where: { id: m.id },
      data: {
        status: 'IN_PROGRESS',
        startedAt: visits.find((v) => v.missionId === m.id)!.checkInAtDevice!,
      },
    });
  }
  return {
    reports: reports.length,
    visits: visits.length,
    addenda: addenda.length,
    evidence: evidence.length,
    inProgress: started.length,
    skipped: false,
  };
}
