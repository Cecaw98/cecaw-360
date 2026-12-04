// Module 2 — Exécution terrain et comptes rendus (F-006 à F-013, T02, T03, T05).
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
let agt001: Session;
const ids = {} as Record<string, string>;
const REF = { latitude: 4.05, longitude: 9.7 };

const now = () => new Date().toISOString();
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

/** Corps multipart minimal (une photo + champs texte). */
function multipart(
  fields: Record<string, string>,
  file: { name: string; type: string; data: Buffer },
) {
  const boundary = `----cecaw${randomUUID()}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
  );
  parts.push(file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

function upload(
  session: Session,
  fields: Record<string, string>,
  file: { name: string; type: string; data: Buffer },
) {
  const { body, contentType } = multipart(fields, file);
  return ctx.app.inject({
    method: 'POST',
    url: '/api/v1/evidence',
    cookies: session.cookies,
    headers: {
      'x-csrf-token': session.csrf,
      'idempotency-key': key(),
      'content-type': contentType,
    },
    payload: body,
  });
}

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b1e2b70000000049454e44ae426082',
  'hex',
);

const validRecovery = {
  visitOutcome: 'DONE',
  personMet: 'CLIENT',
  observations: 'Débiteur rencontré sur son lieu d’activité.',
  contactAttempted: true,
  contactEffective: true,
  promiseMade: true,
  promiseAmount: '25000',
  promiseDate: '2026-12-24',
  nextRecoveryAction: 'REVISIT',
};

/** Crée une mission de recouvrement du jour, affectée à AGT-001, sur le lieu de référence vérifié. */
async function newMission() {
  const res = await send(sup01, '/api/v1/missions', {
    missionTypeId: ids.RECOVERY_VISIT,
    title: `Exécution ${randomUUID().slice(0, 6)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: ids.client01,
    locationId: ids.location,
    assignedToId: ids.AGT001,
    scheduledStartAt: minutesAgo(90),
    scheduledEndAt: minutesAgo(30),
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

async function newSavingsMission() {
  const clients = await ctx.prisma.clientReference.findMany({
    where: { agencyId: ids.AG01, sourceSystem: 'AUXOBANK', collectorCode: { not: null } },
    orderBy: { sourceClientId: 'asc' },
    take: 2,
  });
  expect(clients).toHaveLength(2);
  expect(clients[0]!.collectorCode).toBe(clients[1]!.collectorCode);
  const res = await send(sup01, '/api/v1/missions', {
    missionTypeId: ids.MOBILE_SAVINGS_SUPERVISION,
    title: `Contrôle Épargne ${randomUUID().slice(0, 6)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: clients[0]!.id,
    collectorCode: clients[0]!.collectorCode,
    clientIds: clients.map((client) => client.id),
    assignedToId: ids.AGT001,
    scheduledStartAt: minutesAgo(90),
    scheduledEndAt: minutesAgo(30),
  });
  expect(res.statusCode, res.body).toBe(201);
  return { id: res.json().id as string, clients };
}

async function runVisit(
  missionId: string,
  gps: { latitude: number; longitude: number; accuracyMeters: number } | null,
) {
  const start = await send(agt001, `/api/v1/missions/${missionId}/start`, {
    startedAtDevice: minutesAgo(40),
    ...(gps
      ? { gps: { ...gps, capturedAtDevice: minutesAgo(40) } }
      : { gpsUnavailableReason: 'PERMISSION_DENIED' }),
  });
  expect(start.statusCode, start.body).toBe(201);
  const report = await send(agt001, '/api/v1/reports', {
    missionId,
    startedAtDevice: minutesAgo(39),
    payload: {},
  });
  expect(report.statusCode, report.body).toBe(201);
  const out = await send(agt001, `/api/v1/visits/${start.json().id}/check-out`, {
    endedAtDevice: minutesAgo(10),
    ...(gps
      ? { gps: { ...gps, capturedAtDevice: minutesAgo(10) } }
      : { gpsUnavailableReason: 'PERMISSION_DENIED' }),
  });
  expect(out.statusCode, out.body).toBe(200);
  return { visitId: start.json().id as string, reportId: report.json().id as string };
}

beforeAll(async () => {
  ctx = await setupTestApp();
  const p = ctx.prisma;
  ids.AG01 = (await p.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  for (const c of ['AGT-001', 'SUP-01'])
    ids[c.replace('-', '')] = (await p.user.findUniqueOrThrow({ where: { employeeCode: c } })).id;
  ids.RECOVERY_VISIT = (
    await p.missionType.findUniqueOrThrow({ where: { code: 'RECOVERY_VISIT' } })
  ).id;
  ids.MOBILE_SAVINGS_SUPERVISION = (
    await p.missionType.findUniqueOrThrow({ where: { code: 'MOBILE_SAVINGS_SUPERVISION' } })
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
        addressText: 'Marché central, étal 12 (test)',
        latitude: REF.latitude,
        longitude: REF.longitude,
        accuracyMeters: 8,
        verificationStatus: 'VERIFIED',
      },
    })
  ).id;
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));

describe('Démarrage et fin de visite (GPS ponctuel)', () => {
  it('exige une position ou le motif de son absence, et une clé d’idempotence', async () => {
    const missionId = await newMission();
    expect(
      (await send(agt001, `/api/v1/missions/${missionId}/start`, { startedAtDevice: now() }))
        .statusCode,
    ).toBe(400);
    const noKey = await post(ctx.app, agt001, `/api/v1/missions/${missionId}/start`, {
      payload: { startedAtDevice: now(), gpsUnavailableReason: 'TIMEOUT' },
    });
    expect(noKey.statusCode).toBe(400);
  });

  it('seul l’agent affecté démarre ; un rejeu ne crée pas de seconde visite', async () => {
    const missionId = await newMission();
    const other = await login(ctx.app, 'AGT-002');
    expect(
      (
        await send(other, `/api/v1/missions/${missionId}/start`, {
          startedAtDevice: now(),
          gpsUnavailableReason: 'TIMEOUT',
        })
      ).statusCode,
    ).toBe(404);
    const k = key();
    const body = {
      startedAtDevice: now(),
      gps: { ...REF, accuracyMeters: 10, capturedAtDevice: now() },
    };
    const first = await send(agt001, `/api/v1/missions/${missionId}/start`, body, { key: k });
    const replay = await send(agt001, `/api/v1/missions/${missionId}/start`, body, { key: k });
    expect(first.statusCode).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.json().id).toBe(first.json().id);
    expect(await ctx.prisma.visit.count({ where: { missionId } })).toBe(1);
    const again = await send(agt001, `/api/v1/missions/${missionId}/start`, body);
    expect(again.statusCode).toBe(409);
    const m = await ctx.prisma.mission.findUniqueOrThrow({ where: { id: missionId } });
    expect(m.status).toBe('IN_PROGRESS');
  });
});

describe('Grille de supervision Épargne mobile (D-046)', () => {
  it('horodate les résultats, garantit le rejeu idempotent et valide les effectifs au gel', async () => {
    const { id: missionId, clients } = await newSavingsMission();
    const started = await send(agt001, `/api/v1/missions/${missionId}/start`, {
      startedAtDevice: minutesAgo(40),
      gpsUnavailableReason: 'PERMISSION_DENIED',
    });
    expect(started.statusCode, started.body).toBe(201);

    const recordedAtDevice = minutesAgo(20);
    const stopBody = { outcome: 'CHECKED', recordedAtDevice, offline: true };
    const stopUrl = `/api/v1/missions/${missionId}/supervision-stops/${clients[0]!.id}`;
    const stopKey = key();
    const noKey = await post(ctx.app, agt001, stopUrl, { payload: stopBody });
    expect(noKey.statusCode).toBe(400);
    const first = await send(agt001, stopUrl, stopBody, { key: stopKey });
    const replay = await send(agt001, stopUrl, stopBody, { key: stopKey });
    expect(first.statusCode, first.body).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(
      (
        await send(agt001, stopUrl, { ...stopBody, outcome: 'ABSENT' }, { key: stopKey })
      ).statusCode,
    ).toBe(422);
    const replacement = await send(
      agt001,
      stopUrl,
      { ...stopBody, outcome: 'ABSENT' },
    );
    expect(replacement.statusCode).toBe(409);

    const futureDeviceTime = new Date(Date.now() + 60_000).toISOString();
    const absent = await send(
      agt001,
      `/api/v1/missions/${missionId}/supervision-stops/${clients[1]!.id}`,
      { outcome: 'ABSENT', recordedAtDevice: futureDeviceTime, offline: false },
    );
    expect(absent.statusCode, absent.body).toBe(200);
    const stop = await ctx.prisma.supervisionStop.findUniqueOrThrow({
      where: { missionId_clientId: { missionId, clientId: clients[0]!.id } },
    });
    expect(stop).toMatchObject({ outcome: 'CHECKED', offlineFlag: true });
    expect(stop.recordedAtDevice?.toISOString()).toBe(recordedAtDevice);
    expect(stop.receivedAtServer).not.toBeNull();
    expect(stop.syncedAtServer).not.toBeNull();
    expect(stop.syncedAtServer!.getTime()).toBeGreaterThanOrEqual(stop.receivedAtServer!.getTime());
    expect(
      await ctx.prisma.auditEvent.count({
        where: {
          action: 'SUPERVISION_STOP_RECORDED',
          entityId: `${missionId}:${clients[0]!.id}`,
        },
      }),
    ).toBe(1);
    const timeAnomaly = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: {
        action: 'SUPERVISION_STOP_RECORDED',
        entityId: `${missionId}:${clients[1]!.id}`,
      },
    });
    expect(timeAnomaly.afterJson).toMatchObject({ deviceTimestampInFuture: true });

    const report = await send(agt001, '/api/v1/reports', {
      missionId,
      startedAtDevice: minutesAgo(39),
      payload: {},
    });
    expect(report.statusCode, report.body).toBe(201);
    expect(report.json().form).toMatchObject({
      code: 'FORM_MOBILE_SAVINGS_CONTROL',
      version: 3,
    });
    const checkedOut = await send(agt001, `/api/v1/visits/${started.json().id}/check-out`, {
      endedAtDevice: minutesAgo(5),
      gpsUnavailableReason: 'PERMISSION_DENIED',
    });
    expect(checkedOut.statusCode, checkedOut.body).toBe(200);

    const reportPayload = {
      visitOutcome: 'DONE',
      personMet: 'CLIENT',
      observations: 'Contrôle fictif effectué.',
      collectorMet: true,
      booksChecked: 1,
      discrepanciesFound: false,
      commercialName: 'Agent de démonstration',
      activityZone: 'Centre',
      controlType: 'Terrain',
      documentsUsed: 'Carnets de collecte',
      portfolioTotal: 4,
      clientsTargeted: 2,
      clientsChecked: 2,
      clientsAbsent: 0,
      clientsNotVisited: 0,
      majorFindings: 'Aucune anomalie majeure.',
      minorFindings: 'Aucune anomalie mineure.',
      commercialRecommendations: 'Poursuivre les contrôles.',
      agencyRecommendations: 'Assurer le suivi.',
    };
    const submitUrl = `/api/v1/reports/${report.json().id}/submit`;
    const invalid = await send(agt001, submitUrl, {
      payload: reportPayload,
      recordedAtDevice: now(),
      offline: false,
    });
    expect(invalid.statusCode, invalid.body).toBe(422);
    expect(invalid.json().message).toContain('grille des passages');

    const valid = await send(agt001, submitUrl, {
      payload: {
        ...reportPayload,
        clientsChecked: 1,
        clientsAbsent: 1,
        absenceReasons: 'Un client était absent lors du passage.',
      },
      recordedAtDevice: now(),
      offline: false,
    });
    expect(valid.statusCode, valid.body).toBe(200);
  });

  it('conserve le formulaire v2 pour une sortie sans clients ciblés', async () => {
    const planned = await send(agt001, '/api/v1/missions', {
      missionTypeId: ids.MOBILE_SAVINGS_SUPERVISION,
      title: `Sortie spontanée Épargne ${randomUUID().slice(0, 6)}`,
      agencyId: ids.AG01,
      targetType: 'CLIENT',
      targetId: ids.client01,
      spontaneous: true,
      spontaneousReason: 'Vérification ponctuelle demandée par l’agence',
      scheduledStartAt: minutesAgo(90),
      scheduledEndAt: minutesAgo(30),
    });
    expect(planned.statusCode, planned.body).toBe(201);
    const missionId = planned.json().id as string;
    const assigned = await send(sup01, `/api/v1/missions/${missionId}/assign`, {
      agentId: ids.AGT001,
    });
    expect(assigned.statusCode, assigned.body).toBe(200);
    const started = await send(agt001, `/api/v1/missions/${missionId}/start`, {
      startedAtDevice: minutesAgo(40),
      gpsUnavailableReason: 'PERMISSION_DENIED',
    });
    expect(started.statusCode, started.body).toBe(201);
    const report = await send(agt001, '/api/v1/reports', {
      missionId,
      startedAtDevice: minutesAgo(39),
      payload: {},
    });
    expect(report.statusCode, report.body).toBe(201);
    expect(report.json().form).toMatchObject({
      code: 'FORM_MOBILE_SAVINGS_CONTROL',
      version: 2,
    });
  });

  it('refuse la lecture et la saisie d’un passage depuis une autre agence', async () => {
    const { id: missionId, clients } = await newSavingsMission();
    const otherAgencyAgent = await login(ctx.app, 'AGT-004');
    const result = await send(
      otherAgencyAgent,
      `/api/v1/missions/${missionId}/supervision-stops/${clients[0]!.id}`,
      { outcome: 'CHECKED', recordedAtDevice: now(), offline: false },
    );
    expect(result.statusCode).toBe(404);
  });
});

describe('Rapport : brouillon, soumission figée, addendum, relecture', () => {
  let missionId: string;
  let reportId: string;
  let submitKey: string;
  let submitBody: Record<string, unknown>;

  beforeAll(async () => {
    missionId = await newMission();
    ({ reportId } = await runVisit(missionId, { ...REF, accuracyMeters: 9 }));
  });

  it('crée un brouillon unique attaché à la version du formulaire', async () => {
    const r = (await get(ctx.app, agt001, `/api/v1/reports/${reportId}`)).json();
    expect(r).toMatchObject({ status: 'DRAFT', form: { code: 'FORM_RECOVERY_VISIT', version: 1 } });
    const dup = await send(agt001, '/api/v1/reports', {
      missionId,
      startedAtDevice: now(),
      payload: {},
    });
    expect(dup.statusCode).toBe(409);
  });

  it('sauvegarde un brouillon incomplet ; refuse un champ inconnu ou mal typé', async () => {
    expect(
      (
        await send(
          agt001,
          `/api/v1/reports/${reportId}`,
          { payload: { observations: 'En cours' } },
          { method: 'PATCH' },
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await send(
          agt001,
          `/api/v1/reports/${reportId}`,
          { payload: { paiementRecu: true } },
          { method: 'PATCH' },
        )
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await send(
          agt001,
          `/api/v1/reports/${reportId}`,
          { payload: { promiseAmount: 25000 } },
          { method: 'PATCH' },
        )
      ).statusCode,
    ).toBe(400);
  });

  it('refuse une soumission incomplète avec des messages par champ', async () => {
    const res = await send(agt001, `/api/v1/reports/${reportId}/submit`, {
      payload: { observations: 'x' },
      recordedAtDevice: now(),
    });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json().details)).toContain(
      '« Résultat de la visite » est obligatoire.',
    );
  });

  it('T02 : soumission sur place — rapport figé, haché, cohérent, mission clôturée (D-014)', async () => {
    submitKey = key();
    submitBody = { payload: validRecovery, recordedAtDevice: minutesAgo(5) };
    const res = await send(agt001, `/api/v1/reports/${reportId}/submit`, submitBody, {
      key: submitKey,
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = res.json();
    expect(r.status).toBe('SUBMITTED');
    expect(r.coherence.status).toBe('ON_SITE_COHERENT');
    expect(r.hashVerified).toBe(true);
    expect(r.immutableHash).toMatch(/^[0-9a-f]{64}$/);
    expect(r.timestamps.recordedAtDevice).not.toBe(r.timestamps.receivedAtServer);
    expect(r.versions).toHaveLength(1);
    const mission = await ctx.prisma.mission.findUniqueOrThrow({ where: { id: missionId } });
    expect(mission.status).toBe('CLOSED');
    const visit = await ctx.prisma.visit.findUniqueOrThrow({ where: { missionId } });
    expect(visit).toMatchObject({ contactAttempted: true, contactEffective: true });
  });

  it('un rejeu de la soumission renvoie la même réponse sans nouvelle version', async () => {
    const replay = await send(agt001, `/api/v1/reports/${reportId}/submit`, submitBody, {
      key: submitKey,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(await ctx.prisma.reportVersion.count({ where: { reportId } })).toBe(1);
  });

  it('T05 : refuse toute modification du rapport soumis par les endpoints ordinaires', async () => {
    const patch = await send(
      agt001,
      `/api/v1/reports/${reportId}`,
      { payload: { observations: 'Réécrit' } },
      { method: 'PATCH' },
    );
    expect(patch.statusCode).toBe(409);
    expect(patch.json().message).toMatch(/figé/);
    const resubmit = await send(agt001, `/api/v1/reports/${reportId}/submit`, {
      payload: validRecovery,
      recordedAtDevice: now(),
    });
    expect(resubmit.statusCode).toBe(409);
    const stored = await ctx.prisma.report.findUniqueOrThrow({ where: { id: reportId } });
    expect((stored.payloadJson as Record<string, unknown>).observations).toBe(
      validRecovery.observations,
    );
  });

  it('ajoute un addendum motivé, en version chaînée, sans modifier le constat initial', async () => {
    const res = await send(agt001, `/api/v1/reports/${reportId}/addenda`, {
      reason: 'Le débiteur a rappelé pour préciser la date promise.',
      changes: { promiseDate: '2026-12-26' },
    });
    expect(res.statusCode, res.body).toBe(201);
    const r = res.json();
    expect(r.versions.map((v: { kind: string }) => v.kind)).toEqual(['INITIAL', 'ADDENDUM']);
    expect(r.payload.promiseDate).toBe('2026-12-24');
    expect(r.addenda[0].changes).toEqual({ promiseDate: '2026-12-26' });
    const v2 = await ctx.prisma.reportVersion.findFirstOrThrow({
      where: { reportId, versionNumber: 2 },
    });
    expect((v2.payloadJson as { previousHash: string }).previousHash).toBe(r.immutableHash);
    const short = await send(agt001, `/api/v1/reports/${reportId}/addenda`, {
      reason: 'court',
      changes: { observations: 'x' },
    });
    expect(short.statusCode).toBe(400);
  });

  it('relecture : refusée à l’auteur, possible pour le superviseur de l’agence', async () => {
    expect(
      (
        await post(ctx.app, agt001, `/api/v1/reports/${reportId}/review`, {
          payload: { outcome: 'REVIEWED' },
        })
      ).statusCode,
    ).toBe(403);
    const res = await post(ctx.app, sup01, `/api/v1/reports/${reportId}/review`, {
      payload: { outcome: 'REVIEWED', comment: 'RAS' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().review).toEqual({ status: 'REVIEWED', reason: 'RAS' });
  });

  it('produit un PDF et journalise l’export', async () => {
    const res = await get(ctx.app, sup01, `/api/v1/reports/${reportId}/pdf`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'REPORT_PDF_EXPORTED', entityId: reportId },
      }),
    ).toBe(1);
  });

  it('T12 : un superviseur ou un agent d’une autre agence ne lit pas le rapport (404)', async () => {
    for (const code of ['SUP-02', 'AGT-004', 'AGT-002']) {
      const s = await login(ctx.app, code);
      expect((await get(ctx.app, s, `/api/v1/reports/${reportId}`)).statusCode, code).toBe(404);
      expect((await get(ctx.app, s, `/api/v1/reports/${reportId}/pdf`)).statusCode, code).toBe(404);
    }
  });
});

describe('Intégrité des rapports du seed', () => {
  it('l’empreinte d’un rapport généré par le seed est vérifiée par l’API', async () => {
    const seeded = await ctx.prisma.report.findFirstOrThrow({
      where: {
        status: 'SUBMITTED',
        mission: { agencyId: ids.AG01 },
        versions: { some: { kind: 'INITIAL' } },
      },
      orderBy: { submittedAtServer: 'asc' },
    });
    const res = await get(ctx.app, sup01, `/api/v1/reports/${seeded.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().hashVerified).toBe(true);
  });
});

describe('Cohérence GPS (T03)', () => {
  const submitWith = async (
    gps: { latitude: number; longitude: number; accuracyMeters: number } | null,
  ) => {
    const missionId = await newMission();
    const { reportId } = await runVisit(missionId, gps);
    const res = await send(agt001, `/api/v1/reports/${reportId}/submit`, {
      payload: validRecovery,
      recordedAtDevice: minutesAgo(5),
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  };

  it('qualifie une position imprécise (GPS_INACCURATE) sans calculer de distance', async () => {
    const r = await submitWith({ ...REF, accuracyMeters: 200 });
    expect(r.coherence).toMatchObject({ status: 'GPS_INACCURATE', distanceMeters: null });
    expect(r.coherence.explanation).toMatch(/Précision GPS insuffisante/);
  });

  it('signale l’absence de GPS avec son motif', async () => {
    const r = await submitWith(null);
    expect(r.coherence.status).toBe('GPS_UNAVAILABLE');
    expect(r.visit.checkInGpsUnavailableReason).toBe('PERMISSION_DENIED');
  });

  it('signale une position hors lieu à examiner, sans qualification de fraude', async () => {
    const r = await submitWith({ latitude: 4.07, longitude: 9.72, accuracyMeters: 10 });
    expect(r.coherence.status).toBe('OFF_SITE_REVIEW');
    expect(r.coherence.explanation).not.toMatch(/fraudeur/i);
  });
});

describe('Photos (stockage privé, D-009)', () => {
  let reportId: string;
  beforeAll(async () => {
    const missionId = await newMission();
    ({ reportId } = await runVisit(missionId, { ...REF, accuracyMeters: 9 }));
  });

  it('accepte une photo PNG, calcule son empreinte et la sert à l’auteur et à l’encadrement seulement', async () => {
    const res = await upload(
      agt001,
      { reportId, capturedAtDevice: now() },
      { name: 'p.png', type: 'image/png', data: PNG },
    );
    expect(res.statusCode, res.body).toBe(201);
    const ev = res.json();
    expect(ev.sha256).toMatch(/^[0-9a-f]{64}$/);
    const own = await get(ctx.app, agt001, `/api/v1/evidence/${ev.id}`);
    expect(own.statusCode).toBe(200);
    expect(own.rawPayload.equals(PNG)).toBe(true);
    expect(own.headers['cache-control']).toBe('private, no-store');
    expect((await get(ctx.app, sup01, `/api/v1/evidence/${ev.id}`)).statusCode).toBe(200);
    const outsider = await login(ctx.app, 'AGT-004');
    expect((await get(ctx.app, outsider, `/api/v1/evidence/${ev.id}`)).statusCode).toBe(404);
  });

  it('refuse un fichier dont le contenu n’est pas une image, même annoncé comme JPEG', async () => {
    const res = await upload(
      agt001,
      { reportId },
      { name: 'x.jpg', type: 'image/jpeg', data: Buffer.from('<script>alert(1)</script>') },
    );
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/Format refusé/);
  });

  it('refuse une photo trop volumineuse (> 5 Mo)', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await upload(
      agt001,
      { reportId },
      { name: 'big.png', type: 'image/png', data: big },
    );
    expect([400, 413]).toContain(res.statusCode);
  });
});

describe('Prospects et lieux (scénario 1, F-013)', () => {
  it('un agent crée un prospect avec son lieu capté sur place ; un rejeu ne le duplique pas', async () => {
    const k = key();
    const body = {
      firstName: 'Aïcha',
      lastName: 'Test',
      businessName: 'Boutique Test',
      activity: 'Commerce de vivres',
      agencyId: ids.AG01,
      recordedAtDevice: now(),
      location: {
        locationType: 'BUSINESS',
        addressText: 'Carrefour test',
        gps: { ...REF, accuracyMeters: 12, capturedAtDevice: now() },
      },
    };
    const res = await send(agt001, '/api/v1/prospects', body, { key: k });
    expect(res.statusCode, res.body).toBe(201);
    const p = res.json();
    expect(p.reference).toMatch(/^PRO-\d{4}-\d{6}$/);
    expect(p.location.verificationStatus).toBe('VISITED');
    const replay = await send(agt001, '/api/v1/prospects', body, { key: k });
    expect(replay.json().id).toBe(p.id);
    expect(
      await ctx.prisma.prospect.count({
        where: { lastName: 'Test', businessName: 'Boutique Test' },
      }),
    ).toBeGreaterThanOrEqual(1);
    ids.prospectLocation = p.location.id;
  });

  it('crée domicile et activité atomiquement avec des coordonnées indépendantes et sans doublon au rejeu', async () => {
    const body = {
      firstName: 'Deux',
      lastName: 'Lieux',
      businessName: `Double-${key()}`,
      agencyId: ids.AG01,
      recordedAtDevice: now(),
      locations: [
        {
          locationType: 'BUSINESS',
          addressText: 'Marché fictif',
          gps: { latitude: 4.05, longitude: 9.7, accuracyMeters: 12, capturedAtDevice: now() },
        },
        {
          locationType: 'HOME',
          addressText: 'Domicile fictif',
          gps: { latitude: 4.08, longitude: 9.73, accuracyMeters: 18, capturedAtDevice: now() },
        },
      ],
    };
    const k = key();
    const res = await send(agt001, '/api/v1/prospects', body, { key: k });
    expect(res.statusCode, res.body).toBe(201);
    const p = res.json();
    expect(p.locations).toHaveLength(2);
    expect(p.locations[0]).toMatchObject({ locationType: 'BUSINESS', latitude: 4.05 });
    expect(p.locations[1]).toMatchObject({ locationType: 'HOME', latitude: 4.08 });
    expect((await send(agt001, '/api/v1/prospects', body, { key: k })).json().id).toBe(p.id);
    expect(await ctx.prisma.location.count({ where: { ownerId: p.id } })).toBe(2);
    expect(
      await ctx.prisma.locationHistory.count({
        where: { locationId: { in: p.locations.map((l: { id: string }) => l.id) } },
      }),
    ).toBe(2);
    const malformed = {
      ...body,
      businessName: `Invalid-${key()}`,
      locations: [body.locations[0], { ...body.locations[1], addressText: 'x' }],
    };
    expect((await send(agt001, '/api/v1/prospects', malformed)).statusCode).toBe(400);
    expect(
      await ctx.prisma.prospect.count({ where: { businessName: malformed.businessName } }),
    ).toBe(0);
    expect(
      (
        await send(agt001, '/api/v1/prospects', {
          ...body,
          locations: [body.locations[0], body.locations[0]],
        })
      ).statusCode,
    ).toBe(400);
  });

  it('refuse la création d’un prospect dans une autre agence', async () => {
    const ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
    const res = await send(agt001, '/api/v1/prospects', {
      firstName: 'X',
      lastName: 'Y',
      agencyId: ag02,
      recordedAtDevice: now(),
    });
    expect(res.statusCode).toBe(403);
  });

  it('la vérification d’un lieu relève de l’encadrement ; chaque modification est historisée', async () => {
    const byAgent = await send(
      agt001,
      `/api/v1/locations/${ids.prospectLocation}`,
      { verificationStatus: 'VERIFIED', reason: 'Je confirme' },
      { method: 'PATCH' },
    );
    expect(byAgent.statusCode).toBe(403);
    const chef = await login(ctx.app, 'CHF-01');
    const ok = await send(
      chef,
      `/api/v1/locations/${ids.prospectLocation}`,
      { verificationStatus: 'VERIFIED', reason: 'Contrôlé lors de la tournée' },
      { method: 'PATCH' },
    );
    expect(ok.statusCode, ok.body).toBe(200);
    const history = (
      await get(ctx.app, chef, `/api/v1/locations/${ids.prospectLocation}/history`)
    ).json().items;
    expect(history.map((h: { newStatus: string }) => h.newStatus)).toEqual(['VISITED', 'VERIFIED']);
    expect(history[1].reason).toBe('Contrôlé lors de la tournée');
    const outsider = await login(ctx.app, 'SUP-02');
    expect(
      (await get(ctx.app, outsider, `/api/v1/locations/${ids.prospectLocation}/history`))
        .statusCode,
    ).toBe(404);
  });
});
