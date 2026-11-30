// Module 3 — Actions de suivi, échéances, relances, escalades, notifications et alertes
// (F-016, F-017, T07, D-021, D-025).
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

type Key =
  'AG01' | 'AGT001' | 'AGT002' | 'SUP01' | 'CHF01' | 'SUP02' | 'RECOVERY_VISIT' | 'client01';
let ctx: TestContext;
let sup01: Session;
let agt001: Session;
let agt002: Session;
let sup02: Session;
let chf01: Session;
const ids = {} as Record<Key, string>;
const GPS = { latitude: 4.05, longitude: 9.7, accuracyMeters: 10 };

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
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

async function newMission(assignedToId = ids.AGT001) {
  const res = await send(sup01, '/api/v1/missions', {
    missionTypeId: ids.RECOVERY_VISIT,
    title: `Actions ${randomUUID().slice(0, 6)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: ids.client01,
    assignedToId,
    scheduledStartAt: minutesAgo(90),
    scheduledEndAt: minutesAgo(30),
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

/** Visite et rapport de recouvrement soumis par AGT-001 avec le payload donné. */
async function submitRecovery(payload: Record<string, unknown>, submitKey = key()) {
  const missionId = await newMission();
  const start = await send(agt001, `/api/v1/missions/${missionId}/start`, {
    startedAtDevice: minutesAgo(40),
    gps: { ...GPS, capturedAtDevice: minutesAgo(40) },
  });
  const report = await send(agt001, '/api/v1/reports', {
    missionId,
    startedAtDevice: minutesAgo(39),
    payload: {},
  });
  await send(agt001, `/api/v1/visits/${start.json().id}/check-out`, {
    endedAtDevice: minutesAgo(10),
    gps: { ...GPS, capturedAtDevice: minutesAgo(10) },
  });
  const body = { payload, recordedAtDevice: minutesAgo(5) };
  const submit = await send(agt001, `/api/v1/reports/${report.json().id}/submit`, body, {
    key: submitKey,
  });
  expect(submit.statusCode, submit.body).toBe(200);
  return { missionId, reportId: report.json().id as string, body };
}

const recoveryBase = {
  visitOutcome: 'DONE',
  personMet: 'CLIENT',
  observations: 'Débiteur rencontré.',
  contactAttempted: true,
  contactEffective: true,
  promiseMade: false,
};

async function createAction(
  session: Session,
  body: Record<string, unknown>,
  k = key(),
): Promise<ReturnType<typeof send>> {
  return send(session, '/api/v1/actions', body, { key: k });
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
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
  agt002 = await login(ctx.app, 'AGT-002');
  sup02 = await login(ctx.app, 'SUP-02');
  chf01 = await login(ctx.app, 'CHF-01');
});
afterAll(async () => teardown(ctx));

describe('Création d’une action (F-016, T07)', () => {
  it('l’encadrement crée une action consécutive à une mission, sans doublon au rejeu', async () => {
    const missionId = await newMission();
    const k = key();
    const body = {
      actionType: 'CALL',
      description: 'Rappeler le débiteur pour confirmer la date de passage.',
      dueAt: inDays(3),
      assignedToId: ids.AGT001,
      missionId,
    };
    const res = await createAction(sup01, body, k);
    expect(res.statusCode, res.body).toBe(201);
    const a = res.json();
    expect(a.reference).toMatch(/^ACT-\d{4}-\d{6}$/);
    expect(a.status).toBe('OPEN');
    expect(a.mission.id).toBe(missionId);
    expect(a.clientLabel).not.toBeNull();
    expect(a.history).toHaveLength(1);
    const replay = await createAction(sup01, body, k);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.json().id).toBe(a.id);
    expect(await ctx.prisma.followUpAction.count({ where: { missionId } })).toBe(1);
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.AGT001, type: 'ACTION_ASSIGNED', relatedEntityId: a.id },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.auditEvent.count({ where: { action: 'ACTION_OPENED', entityId: a.id } }),
    ).toBe(1);
  });

  it('un agent déclare une action pour lui seul ; hors périmètre : 404', async () => {
    const missionId = await newMission();
    const body = {
      actionType: 'REVISIT',
      description: 'Repasser vendredi matin.',
      dueAt: inDays(2),
      missionId,
    };
    expect((await createAction(agt001, { ...body, assignedToId: ids.AGT002 })).statusCode).toBe(
      403,
    );
    const own = await createAction(agt001, { ...body, assignedToId: ids.AGT001 });
    expect(own.statusCode, own.body).toBe(201);
    // Personne d'une autre agence : refusée comme responsable.
    expect((await createAction(sup01, { ...body, assignedToId: ids.SUP02 })).statusCode).toBe(422);
    // Mission d'une autre agence : 404 (on ne révèle pas son existence).
    expect((await createAction(sup02, { ...body, assignedToId: ids.SUP02 })).statusCode).toBe(404);
    expect((await get(ctx.app, sup02, `/api/v1/actions/${own.json().id}`)).statusCode).toBe(404);
    expect((await get(ctx.app, agt002, `/api/v1/actions/${own.json().id}`)).statusCode).toBe(404);
  });

  it('refuse une échéance passée et une action sans rattachement', async () => {
    const missionId = await newMission();
    expect(
      (
        await createAction(sup01, {
          actionType: 'CALL',
          description: 'Échéance passée',
          dueAt: minutesAgo(60),
          assignedToId: ids.AGT001,
          missionId,
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await createAction(sup01, {
          actionType: 'CALL',
          description: 'Sans mission',
          dueAt: inDays(1),
          assignedToId: ids.AGT001,
        })
      ).statusCode,
    ).toBe(400);
  });
});

describe('Action issue d’un rapport soumis (D-025)', () => {
  it('crée une seule action à partir de la prochaine action et de l’échéance saisies', async () => {
    const k = key();
    const { missionId, reportId, body } = await submitRecovery(
      {
        ...recoveryBase,
        nextRecoveryAction: 'REVISIT',
        nextActions: 'Repasser avec le relevé de compte.',
        nextActionDueDate: '2030-01-15',
      },
      k,
    );
    // Rejeu de la soumission (file hors connexion) : aucune seconde action.
    await send(agt001, `/api/v1/reports/${reportId}/submit`, body, { key: k });
    const actions = await ctx.prisma.followUpAction.findMany({ where: { missionId } });
    expect(actions).toHaveLength(1);
    const a = actions[0]!;
    expect(a.actionType).toBe('REVISIT');
    expect(a.assignedToId).toBe(ids.AGT001);
    expect(a.sourceReportId).toBe(reportId);
    expect(a.description).toBe('Repasser avec le relevé de compte.');
    // Fin de journée à Douala (UTC+1).
    expect(a.dueAt.toISOString()).toBe('2030-01-15T22:59:00.000Z');
  });

  it('applique l’échéance par défaut provisoire et ne crée rien pour « Aucune »', async () => {
    const withDefault = await submitRecovery({ ...recoveryBase, nextRecoveryAction: 'CALL' });
    const a = await ctx.prisma.followUpAction.findFirstOrThrow({
      where: { missionId: withDefault.missionId },
    });
    const days = (a.dueAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.5);
    expect(days).toBeLessThan(7.1);
    const none = await submitRecovery({ ...recoveryBase, nextRecoveryAction: 'NONE' });
    expect(await ctx.prisma.followUpAction.count({ where: { missionId: none.missionId } })).toBe(0);
  });
});

describe('Suivi : réalisation, vérification, clôture (F-017, T07)', () => {
  let actionId: string;

  beforeAll(async () => {
    const res = await createAction(sup01, {
      actionType: 'DOCUMENT',
      description: 'Récupérer le justificatif d’activité.',
      dueAt: inDays(5),
      assignedToId: ids.AGT001,
      missionId: await newMission(),
    });
    actionId = res.json().id;
  });

  it('le responsable démarre puis déclare la réalisation, horodatée sur le terminal', async () => {
    const start = await send(agt001, `/api/v1/actions/${actionId}/start`, {
      recordedAtDevice: minutesAgo(30),
    });
    expect(start.statusCode, start.body).toBe(200);
    expect(start.json().status).toBe('IN_PROGRESS');
    // L'encadrement ne déclare pas la réalisation à la place du responsable.
    expect(
      (
        await send(sup01, `/api/v1/actions/${actionId}/complete`, {
          recordedAtDevice: minutesAgo(1),
          note: 'Fait par le superviseur',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await send(agt001, `/api/v1/actions/${actionId}/complete`, {
          recordedAtDevice: minutesAgo(1),
        })
      ).statusCode,
    ).toBe(400);
    const k = key();
    const body = {
      recordedAtDevice: minutesAgo(10),
      note: 'Justificatif récupéré et photographié.',
    };
    const done = await send(agt001, `/api/v1/actions/${actionId}/complete`, body, { key: k });
    expect(done.statusCode, done.body).toBe(200);
    const a = done.json();
    expect(a.status).toBe('COMPLETED');
    expect(a.completedOnTime).toBe(true);
    expect(new Date(a.completedAt).getTime()).toBeLessThan(
      new Date(a.completedReceivedAt).getTime(),
    );
    const replay = await send(agt001, `/api/v1/actions/${actionId}/complete`, body, { key: k });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(
      await ctx.prisma.followUpActionEvent.count({ where: { actionId, kind: 'COMPLETED' } }),
    ).toBe(1);
  });

  it('la vérification est faite par l’encadrement, puis l’action est clôturée', async () => {
    expect((await send(agt001, `/api/v1/actions/${actionId}/verify`, {})).statusCode).toBe(403);
    const verified = await send(sup01, `/api/v1/actions/${actionId}/verify`, {});
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json().status).toBe('VERIFIED');
    expect(verified.json().verifiedBy.id).toBe(ids.SUP01);
    expect((await send(sup01, `/api/v1/actions/${actionId}/close`, {})).statusCode).toBe(400);
    const closed = await send(sup01, `/api/v1/actions/${actionId}/close`, {
      comment: 'Justificatif conforme.',
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().status).toBe('CLOSED');
    expect(closed.json().closureReason).toBe('Justificatif conforme.');
    // Transition illégale : 409.
    expect(
      (
        await send(agt001, `/api/v1/actions/${actionId}/start`, {
          recordedAtDevice: minutesAgo(0),
        })
      ).statusCode,
    ).toBe(409);
    const kinds = closed.json().history.map((h: { kind: string }) => h.kind);
    expect(kinds).toEqual(['CREATED', 'STARTED', 'COMPLETED', 'VERIFIED', 'CLOSED']);
    // Une action ne se supprime jamais (trigger).
    await expect(ctx.prisma.followUpAction.delete({ where: { id: actionId } })).rejects.toThrow(
      /CECAW360_ACTION_KEPT/,
    );
  });
});

describe('Échéances, relances, escalades et réaffectation (F-017)', () => {
  let actionId: string;

  beforeAll(async () => {
    actionId = (
      await createAction(sup01, {
        actionType: 'CALL',
        description: 'Relancer le débiteur.',
        dueAt: inDays(1),
        assignedToId: ids.AGT001,
        missionId: await newMission(),
      })
    ).json().id;
  });

  it('une action dont l’échéance est dépassée est affichée « échue » sans être réécrite', async () => {
    await ctx.prisma.followUpAction.update({
      where: { id: actionId },
      data: { dueAt: new Date(Date.now() - 86_400_000) },
    });
    const a = (await get(ctx.app, sup01, `/api/v1/actions/${actionId}`)).json();
    expect(a.status).toBe('OVERDUE');
    expect(a.storedStatus).toBe('OPEN');
    const list = await get(ctx.app, sup01, '/api/v1/actions?status=OVERDUE&pageSize=100');
    expect(list.json().items.map((i: { id: string }) => i.id)).toContain(actionId);
    const alerts = (await get(ctx.app, sup01, '/api/v1/alerts')).json();
    const overdue = alerts.items.find((i: { code: string }) => i.code === 'OVERDUE_ACTIONS');
    expect(overdue.count).toBeGreaterThan(0);
    // Promesses proches de l'échéance : calculées depuis la base (lot 4.3).
    const promises = alerts.items.find((i: { code: string }) => i.code === 'PROMISES_DUE_SOON');
    expect(typeof promises.count).toBe('number');
  });

  it('la relance notifie le responsable ; l’escalade notifie le chef d’agence, une seule fois', async () => {
    expect((await send(agt001, `/api/v1/actions/${actionId}/remind`, {})).statusCode).toBe(403);
    expect((await send(sup01, `/api/v1/actions/${actionId}/remind`, {})).statusCode).toBe(200);
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.AGT001, type: 'ACTION_REMINDER', relatedEntityId: actionId },
      }),
    ).toBe(1);
    const esc = await send(agt001, `/api/v1/actions/${actionId}/escalate`, {
      comment: 'Débiteur injoignable depuis une semaine.',
    });
    expect(esc.statusCode, esc.body).toBe(200);
    expect(esc.json().priority).toBe('URGENT');
    expect(esc.json().escalatedAt).not.toBeNull();
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.CHF01, type: 'ACTION_ESCALATED', relatedEntityId: actionId },
      }),
    ).toBe(1);
    expect(
      (
        await send(agt001, `/api/v1/actions/${actionId}/escalate`, {
          comment: 'Encore une fois.',
        })
      ).statusCode,
    ).toBe(409);
  });

  it('l’encadrement réaffecte et replanifie avec motif ; l’agent ne modifie pas', async () => {
    const url = `/api/v1/actions/${actionId}`;
    expect(
      (await send(agt001, url, { dueAt: inDays(4), reason: 'Report' }, { method: 'PATCH' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await send(sup01, url, { dueAt: minutesAgo(60), reason: 'Passé' }, { method: 'PATCH' }))
        .statusCode,
    ).toBe(422);
    const res = await send(
      sup01,
      url,
      { dueAt: inDays(4), assignedToId: ids.AGT002, reason: 'Agent indisponible cette semaine' },
      { method: 'PATCH' },
    );
    expect(res.statusCode, res.body).toBe(200);
    const a = res.json();
    expect(a.status).toBe('OPEN');
    expect(a.assignedTo.id).toBe(ids.AGT002);
    expect(a.history.map((h: { kind: string }) => h.kind)).toEqual(
      expect.arrayContaining(['REASSIGNED', 'RESCHEDULED']),
    );
    expect(
      await ctx.prisma.notification.count({
        where: { recipientId: ids.AGT002, type: 'ACTION_ASSIGNED', relatedEntityId: actionId },
      }),
    ).toBe(1);
    // L'ancien responsable n'en est ni le responsable ni l'auteur : il ne la voit plus.
    expect((await get(ctx.app, agt001, url)).statusCode).toBe(404);
    expect((await get(ctx.app, agt002, url)).statusCode).toBe(200);
  });
});

describe('Action corrective sur un écart de contre-vérification', () => {
  it('rattache l’action à l’écart, une seule fois', async () => {
    const d = await ctx.prisma.verificationDiscrepancy.findFirst({
      where: {
        kind: 'DIVERGENT',
        actionId: null,
        counterVerification: { status: 'SUBMITTED', originalMission: { agencyId: ids.AG01 } },
      },
      include: { counterVerification: { select: { id: true } } },
    });
    expect(d, 'écart divergent de démonstration en AG-01').not.toBeNull();
    const body = {
      actionType: 'CORRECTIVE',
      description: 'Revoir le constat avec l’agent et compléter le dossier.',
      dueAt: inDays(7),
      assignedToId: ids.CHF01,
      discrepancy: { verificationId: d!.counterVerification.id, fieldCode: d!.fieldCode },
    };
    const res = await createAction(sup01, body);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().discrepancies).toHaveLength(1);
    const linked = await ctx.prisma.verificationDiscrepancy.findUniqueOrThrow({
      where: { id: d!.id },
    });
    expect(linked.actionId).toBe(res.json().id);
    expect((await createAction(sup01, body)).statusCode).toBe(409);
    // Un agent ne lit pas les contre-vérifications : 404.
    expect((await createAction(agt001, { ...body, assignedToId: ids.AGT001 })).statusCode).toBe(
      404,
    );
  });
});

describe('Notifications internes (D-021)', () => {
  it('chacun ne lit et ne marque que ses propres notifications', async () => {
    const list = await get(ctx.app, agt001, '/api/v1/notifications?unread=true');
    expect(list.statusCode).toBe(200);
    const body = list.json();
    expect(body.unread).toBeGreaterThan(0);
    const n = body.items[0];
    expect(n.link).toMatch(/^\/actions\//);
    expect((await send(agt002, `/api/v1/notifications/${n.id}/read`, {})).statusCode).toBe(404);
    const read = await send(agt001, `/api/v1/notifications/${n.id}/read`, {});
    expect(read.statusCode).toBe(200);
    expect(read.json().readAt).not.toBeNull();
    const all = await send(agt001, '/api/v1/notifications/read-all', {});
    expect(all.statusCode).toBe(200);
    expect((await get(ctx.app, agt001, '/api/v1/notifications')).json().unread).toBe(0);
    expect((await get(ctx.app, null, '/api/v1/notifications')).statusCode).toBe(401);
  });

  it('les alertes respectent le périmètre : un agent ne voit pas les contre-visites', async () => {
    const codes = (await get(ctx.app, agt001, '/api/v1/alerts'))
      .json()
      .items.map((i: { code: string }) => i.code);
    expect(codes).toContain('OVERDUE_ACTIONS');
    expect(codes).not.toContain('COUNTER_VISITS_TO_DO');
    const chief = (await get(ctx.app, chf01, '/api/v1/alerts'))
      .json()
      .items.map((i: { code: string }) => i.code);
    expect(chief).toContain('COUNTER_VISITS_TO_DO');
  });
});
