// Module 3 — Contre-vérification indépendante (F-014, F-015, T06, D-022, D-024).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  get,
  login,
  post,
  setupTestApp,
  teardown,
  type Session,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;
let sup01: Session;
let chf01: Session;
let agt001: Session;
let agt002: Session;
let sup02: Session;
type Key =
  | 'AG01'
  | 'AGT001'
  | 'AGT002'
  | 'SUP01'
  | 'CHF01'
  | 'SUP02'
  | 'RECOVERY_VISIT'
  | 'client01'
  | 'location';
const ids = {} as Record<Key, string>;
const REF = { latitude: 4.05, longitude: 9.7 };
/** ~1,1 km au nord du lieu de référence : au-delà du seuil provisoire de distance. */
const FAR = { latitude: 4.06, longitude: 9.7 };

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const key = () => randomUUID();

function send(
  session: Session,
  url: string,
  payload: unknown,
  opts: { key?: string; method?: 'POST' | 'PATCH' } = {},
) {
  return post(ctx.app, session, url, {
    payload,
    method: opts.method ?? 'POST',
    headers: opts.method === 'PATCH' ? {} : { 'idempotency-key': opts.key ?? key() },
  });
}

const originalPayload = {
  visitOutcome: 'DONE',
  personMet: 'CLIENT',
  observations: 'Débiteur rencontré sur son lieu d’activité.',
  contactAttempted: true,
  contactEffective: true,
  arrearsReason: 'ACTIVITY_DOWN',
  promiseMade: false,
  nextRecoveryAction: 'REVISIT',
};

/** Exécute une mission de bout en bout (démarrage, brouillon, fin, soumission). */
async function execute(
  session: Session,
  missionId: string,
  gps: { latitude: number; longitude: number },
  payload: Record<string, unknown>,
) {
  const start = await send(session, `/api/v1/missions/${missionId}/start`, {
    startedAtDevice: minutesAgo(40),
    gps: { ...gps, accuracyMeters: 10, capturedAtDevice: minutesAgo(40) },
  });
  expect(start.statusCode, start.body).toBe(201);
  const report = await send(session, '/api/v1/reports', {
    missionId,
    startedAtDevice: minutesAgo(39),
    payload: {},
  });
  expect(report.statusCode, report.body).toBe(201);
  const out = await send(session, `/api/v1/visits/${start.json().id}/check-out`, {
    endedAtDevice: minutesAgo(5),
    gps: { ...gps, accuracyMeters: 10, capturedAtDevice: minutesAgo(5) },
  });
  expect(out.statusCode, out.body).toBe(200);
  const submit = await send(session, `/api/v1/reports/${report.json().id}/submit`, {
    payload,
    recordedAtDevice: minutesAgo(2),
  });
  return { reportId: report.json().id as string, submit };
}

/** Rapport de recouvrement soumis par AGT-001 sur le lieu de référence vérifié. */
async function submittedReport() {
  const res = await send(sup01, '/api/v1/missions', {
    missionTypeId: ids.RECOVERY_VISIT,
    title: `Contrôlée ${randomUUID().slice(0, 6)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: ids.client01,
    locationId: ids.location,
    assignedToId: ids.AGT001,
    scheduledStartAt: minutesAgo(90),
    scheduledEndAt: minutesAgo(30),
  });
  expect(res.statusCode, res.body).toBe(201);
  const { reportId, submit } = await execute(agt001, res.json().id, REF, originalPayload);
  expect(submit.statusCode, submit.body).toBe(200);
  return { missionId: res.json().id as string, reportId, hash: submit.json().immutableHash };
}

/** Créneau fixe : un rejeu avec la même clé doit envoyer exactement le même corps. */
const SLOT = { scheduledStartAt: minutesAgo(60), scheduledEndAt: minutesAgo(1) };

function createCv(session: Session, reportId: string, assignedToId: string, k = key()) {
  return send(
    session,
    '/api/v1/verifications',
    {
      originalReportId: reportId,
      assignedToId,
      ...SLOT,
      instructions: 'Vérifier la présence du débiteur et son activité.',
    },
    { key: k },
  );
}

beforeAll(async () => {
  ctx = await setupTestApp();
  const p = ctx.prisma;
  ids.AG01 = (await p.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  for (const c of ['AGT-001', 'AGT-002', 'SUP-01', 'CHF-01', 'SUP-02'])
    ids[c.replace('-', '') as Key] = (
      await p.user.findUniqueOrThrow({ where: { employeeCode: c } })
    ).id;
  ids.RECOVERY_VISIT = (
    await p.missionType.findUniqueOrThrow({ where: { code: 'RECOVERY_VISIT' } })
  ).id;
  ids.client01 = (
    await p.clientReference.findFirstOrThrow({
      where: { agencyId: ids.AG01, assignedAgentId: ids.AGT001 },
    })
  ).id;
  ids.location = (
    await p.location.create({
      data: {
        ownerType: 'CLIENT',
        ownerId: ids.client01,
        agencyId: ids.AG01,
        locationType: 'BUSINESS',
        addressText: 'Marché central, étal 7 (test contre-vérification)',
        latitude: REF.latitude,
        longitude: REF.longitude,
        accuracyMeters: 8,
        verificationStatus: 'VERIFIED',
      },
    })
  ).id;
  sup01 = await login(ctx.app, 'SUP-01');
  chf01 = await login(ctx.app, 'CHF-01');
  agt001 = await login(ctx.app, 'AGT-001');
  agt002 = await login(ctx.app, 'AGT-002');
  sup02 = await login(ctx.app, 'SUP-02');
});
afterAll(async () => teardown(ctx));

describe('Création d’une contre-vérification (F-014)', () => {
  it('propose uniquement des contrôleurs habilités et indépendants du rapport', async () => {
    const { reportId } = await submittedReport();
    const res = await get(
      ctx.app,
      sup01,
      `/api/v1/verifications/eligible-verifiers?reportId=${reportId}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json().items.map((u: { id: string }) => u.id);
    expect(list).toContain(ids.SUP01);
    expect(list).toContain(ids.CHF01);
    expect(list).not.toContain(ids.AGT001);
    expect(list).not.toContain(ids.AGT002);
    expect(list).not.toContain(ids.SUP02);
  });

  it('T06 : refuse l’auto-contrôle et un contrôleur non habilité', async () => {
    const { reportId } = await submittedReport();
    const self = await createCv(sup01, reportId, ids.AGT001);
    expect(self.statusCode).toBe(422);
    expect(self.json().message).toContain('indépendante');
    const agent = await createCv(sup01, reportId, ids.AGT002);
    expect(agent.statusCode).toBe(422);
    const otherAgency = await createCv(sup01, reportId, ids.SUP02);
    expect(otherAgency.statusCode).toBe(422);
  });

  it('refuse la création à un agent (403) et hors périmètre d’agence (404)', async () => {
    const { reportId } = await submittedReport();
    expect((await createCv(agt001, reportId, ids.SUP01)).statusCode).toBe(403);
    expect((await createCv(sup02, reportId, ids.SUP02)).statusCode).toBe(404);
    expect((await get(ctx.app, null, '/api/v1/verifications')).statusCode).toBe(401);
  });

  it('crée une mission liée, sans doublon au rejeu ; une seule contre-vérification ouverte', async () => {
    const { reportId, missionId } = await submittedReport();
    const k = key();
    const res = await createCv(sup01, reportId, ids.CHF01, k);
    expect(res.statusCode, res.body).toBe(201);
    const cv = res.json();
    expect(cv.status).toBe('DRAFT');
    expect(cv.verifier.id).toBe(ids.CHF01);
    expect(cv.originalMission.id).toBe(missionId);
    const replay = await createCv(sup01, reportId, ids.CHF01, k);
    expect(replay.statusCode).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.json().id).toBe(cv.id);
    expect(
      await ctx.prisma.counterVerification.count({ where: { originalReportId: reportId } }),
    ).toBe(1);
    expect((await createCv(sup01, reportId, ids.SUP01)).statusCode).toBe(409);

    const mission = await ctx.prisma.mission.findUniqueOrThrow({
      where: { id: cv.verificationMission.id },
      include: { missionType: true },
    });
    expect(mission.missionType.code).toBe('COUNTER_VERIFICATION');
    expect(mission.targetType).toBe('MISSION');
    expect(mission.parentMissionId).toBe(missionId);
    expect(mission.locationId).toBe(ids.location);
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.CHF01, relatedEntityId: mission.id },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'COUNTER_VERIFICATION_CREATED', entityId: cv.id },
      }),
    ).toBe(1);
  });

  it('refuse la réaffectation de la contre-visite à l’auteur ou à un agent', async () => {
    const { reportId } = await submittedReport();
    const cv = (await createCv(sup01, reportId, ids.CHF01)).json();
    const missionId = cv.verificationMission.id;
    const toAuthor = await send(sup01, `/api/v1/missions/${missionId}/assign`, {
      agentId: ids.AGT001,
      reason: 'Test de séparation des tâches',
    });
    expect(toAuthor.statusCode).toBe(422);
    const toAgent = await send(sup01, `/api/v1/missions/${missionId}/assign`, {
      agentId: ids.AGT002,
      reason: 'Test de séparation des tâches',
    });
    expect(toAgent.statusCode).toBe(422);
    const ok = await send(sup01, `/api/v1/missions/${missionId}/assign`, {
      agentId: ids.SUP01,
      reason: 'Disponibilité du superviseur',
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const row = await ctx.prisma.counterVerification.findUniqueOrThrow({ where: { id: cv.id } });
    expect(row.supervisorId).toBe(ids.SUP01);
  });
});

describe('Réalisation et comparaison des constats (F-015, T06)', () => {
  let original: { reportId: string; missionId: string; hash: string };
  let cvId: string;
  let cvMissionId: string;

  beforeAll(async () => {
    original = await submittedReport();
    const cv = (await createCv(sup01, original.reportId, ids.SUP01)).json();
    cvId = cv.id;
    cvMissionId = cv.verificationMission.id;
  });

  it('donne au contrôleur la cible et le formulaire contrôlés, jamais le constat initial', async () => {
    const res = await get(ctx.app, sup01, `/api/v1/missions/${cvMissionId}`);
    expect(res.statusCode, res.body).toBe(200);
    const m = res.json();
    expect(m.allowedActions).toContain('start');
    expect(m.counterVerification.controlledForm).toEqual({
      code: 'FORM_RECOVERY_VISIT',
      version: 1,
    });
    expect(m.counterVerification.controlledTarget.id).toBe(ids.client01);
    expect(JSON.stringify(m)).not.toContain(originalPayload.observations);
  });

  it('un agent terrain ne lit pas les contre-vérifications', async () => {
    expect((await get(ctx.app, agt001, `/api/v1/verifications/${cvId}`)).statusCode).toBe(403);
    expect((await get(ctx.app, sup02, `/api/v1/verifications/${cvId}`)).statusCode).toBe(404);
  });

  it('exige les champs propres au contrôle et calcule les écarts à la soumission', async () => {
    const incomplete = await execute(sup01, cvMissionId, FAR, {
      visitOutcome: 'ABSENT',
      personMet: 'NEIGHBOUR',
      observations: 'Étal fermé ; un voisin indique une absence depuis une semaine.',
    });
    expect(incomplete.submit.statusCode).toBe(400);
    expect(JSON.stringify(incomplete.submit.json().details)).toContain('Conclusion du contrôleur');

    const submit = await send(sup01, `/api/v1/reports/${incomplete.reportId}/submit`, {
      payload: {
        visitOutcome: 'ABSENT',
        personMet: 'NEIGHBOUR',
        observations: 'Étal fermé ; un voisin indique une absence depuis une semaine.',
        placeMatches: 'YES',
        conclusion: 'NOT_CONFIRMED',
        contactAttempted: true,
        contactEffective: false,
      },
      recordedAtDevice: minutesAgo(1),
    });
    expect(submit.statusCode, submit.body).toBe(200);
    expect(submit.json().isCounterVerification).toBe(true);

    const res = await get(ctx.app, sup01, `/api/v1/verifications/${cvId}/compare`);
    expect(res.statusCode, res.body).toBe(200);
    const cv = res.json();
    expect(cv.status).toBe('SUBMITTED');
    expect(cv.overall).toBe('DIVERGENT');
    expect(cv.conclusion).toBe('NOT_CONFIRMED');
    const row = (code: string) =>
      cv.comparison.find((r: { fieldCode: string }) => r.fieldCode === code);
    expect(row('visitOutcome').kind).toBe('DIVERGENT');
    expect(row('contactEffective').kind).toBe('DIVERGENT');
    expect(row('contactAttempted').kind).toBe('CONCORDANT');
    // Champ conditionnel sans objet d'un côté : l'écart est porté par « contact effectif ».
    expect(row('arrearsReason').comparable).toBe(false);
    expect(row('arrearsReason').verifiedDisplay).toBe('Sans objet');
    expect(row('placeMatches').kind).toBe('CONCORDANT');
    expect(row('__gps_presence').kind).toBe('DIVERGENT');
    expect(row('nextRecoveryAction').kind).toBe('NON_VERIFIABLE');
    // Texte libre : affiché côte à côte, sans verdict automatique.
    expect(row('observations').comparable).toBe(false);
    expect(row('observations').kind).toBeNull();
    // Gravité jamais déduite.
    expect(cv.comparison.every((r: { severity: unknown }) => r.severity === null)).toBe(true);
    expect(cv.toQualify).toBeGreaterThan(0);
    expect(cv.allowedActions).toContain('qualify');
    // La contre-visite ne compte pas comme intervention de recouvrement (D-019).
    const visit = await ctx.prisma.visit.findUniqueOrThrow({ where: { missionId: cvMissionId } });
    expect(visit.contactAttempted).toBe(false);
    expect(visit.contactEffective).toBe(false);
  });

  it('le rapport initial reste intact : même contenu, même empreinte, revue COUNTER_VERIFIED', async () => {
    const report = await ctx.prisma.report.findUniqueOrThrow({ where: { id: original.reportId } });
    expect(report.payloadJson).toEqual(originalPayload);
    expect(report.immutableHash).toBe(original.hash);
    expect(report.verificationStatus).toBe('COUNTER_VERIFIED');
    const detail = await get(ctx.app, sup01, `/api/v1/reports/${original.reportId}`);
    expect(detail.json().hashVerified).toBe(true);
    expect(detail.json().counterVerifications).toEqual([
      expect.objectContaining({ id: cvId, status: 'SUBMITTED', overall: 'DIVERGENT' }),
    ]);
    const cv = (await get(ctx.app, sup01, `/api/v1/verifications/${cvId}`)).json();
    expect(cv.originalReportHash).toBe(original.hash);
    expect(cv.originalReportHashVerified).toBe(true);
  });

  it('la gravité est fixée par l’encadrement ; un écart élevé notifie le chef d’agence', async () => {
    const url = `/api/v1/verifications/${cvId}/discrepancies/contactEffective`;
    expect((await send(agt001, url, { severity: 'HIGH' }, { method: 'PATCH' })).statusCode).toBe(
      403,
    );
    expect(
      (
        await send(
          sup01,
          `/api/v1/verifications/${cvId}/discrepancies/contactAttempted`,
          { severity: 'LOW' },
          { method: 'PATCH' },
        )
      ).statusCode,
    ).toBe(422);
    const res = await send(
      sup01,
      url,
      { severity: 'HIGH', comment: 'Contact déclaré non confirmé sur place.' },
      { method: 'PATCH' },
    );
    expect(res.statusCode, res.body).toBe(200);
    const row = res
      .json()
      .comparison.find((r: { fieldCode: string }) => r.fieldCode === 'contactEffective');
    expect(row.severity).toBe('HIGH');
    expect(row.comment).toBe('Contact déclaré non confirmé sur place.');
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.CHF01, type: 'DISCREPANCY_HIGH', relatedEntityId: cvId },
      }),
    ).toBe(1);
    // Requalifier HIGH ne renotifie pas.
    await send(sup01, url, { severity: 'HIGH' }, { method: 'PATCH' });
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.CHF01, type: 'DISCREPANCY_HIGH', relatedEntityId: cvId },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'DISCREPANCY_QUALIFIED', entityId: cvId },
      }),
    ).toBe(2);
    // Le chef d'agence lit la contre-vérification de son agence.
    expect((await get(ctx.app, chf01, `/api/v1/verifications/${cvId}`)).statusCode).toBe(200);
  });

  it('protège en base le résultat de la comparaison et la contre-vérification soumise', async () => {
    const d = await ctx.prisma.verificationDiscrepancy.findFirstOrThrow({
      where: { counterVerificationId: cvId, fieldCode: 'visitOutcome' },
    });
    await expect(
      ctx.prisma.verificationDiscrepancy.update({
        where: { id: d.id },
        data: { kind: 'CONCORDANT' },
      }),
    ).rejects.toThrow(/CECAW360_DISCREPANCY_FROZEN/);
    await expect(
      ctx.prisma.verificationDiscrepancy.delete({ where: { id: d.id } }),
    ).rejects.toThrow(/CECAW360_DISCREPANCY_FROZEN/);
    await expect(
      ctx.prisma.counterVerification.update({
        where: { id: cvId },
        data: { conclusion: 'CONFIRMED' },
      }),
    ).rejects.toThrow(/CECAW360_VERIFICATION_FROZEN/);
  });

  it('liste les contre-vérifications du périmètre, filtrables par résultat', async () => {
    const res = await get(ctx.app, sup01, '/api/v1/verifications?overall=DIVERGENT');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items.map((i: { id: string }) => i.id)).toContain(cvId);
    const other = await get(ctx.app, sup02, '/api/v1/verifications');
    expect(other.json().items.map((i: { id: string }) => i.id)).not.toContain(cvId);
  });
});

describe('Exécution réservée au contrôleur habilité (D-022)', () => {
  it('un agent terrain ne peut jamais exécuter une mission de contrôle', async () => {
    const { reportId } = await submittedReport();
    const cv = (await createCv(sup01, reportId, ids.CHF01)).json();
    // Affectation forcée en base pour simuler une erreur : l'API refuse quand même.
    await ctx.prisma.mission.update({
      where: { id: cv.verificationMission.id },
      data: { assignedToId: ids.AGT002 },
    });
    const start = await send(agt002, `/api/v1/missions/${cv.verificationMission.id}/start`, {
      startedAtDevice: minutesAgo(5),
      gpsUnavailableReason: 'TIMEOUT',
    });
    expect([403, 404]).toContain(start.statusCode);
  });
});
