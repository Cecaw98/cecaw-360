// Module 1 — Planification et affectation (§4.5, F-001 à F-005, T01, T12).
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
const ids = {} as Record<string, string>;
let sup01: Session;
let agt001: Session;

const inDays = (d: number, hour = 9) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() + d);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString();
};

function create(session: Session, payload: Record<string, unknown>, key = randomUUID()) {
  return post(ctx.app, session, '/api/v1/missions', {
    payload,
    headers: { 'idempotency-key': key },
  });
}

function basePayload(extra: Record<string, unknown> = {}) {
  return {
    missionTypeId: ids.RECOVERY_VISIT,
    title: `Recouvrement test ${randomUUID().slice(0, 8)}`,
    agencyId: ids.AG01,
    targetType: 'CLIENT',
    targetId: ids.client01,
    assignedToId: ids.AGT001,
    scheduledStartAt: inDays(3, 8),
    scheduledEndAt: inDays(3, 9),
    ...extra,
  };
}

beforeAll(async () => {
  ctx = await setupTestApp();
  const p = ctx.prisma;
  const agency = async (code: string) => (await p.agency.findUniqueOrThrow({ where: { code } })).id;
  const user = async (code: string) =>
    (await p.user.findUniqueOrThrow({ where: { employeeCode: code } })).id;
  ids.AG01 = await agency('AG-01');
  ids.AG02 = await agency('AG-02');
  for (const code of ['AGT-001', 'AGT-002', 'AGT-004', 'SUP-01', 'SUP-02'])
    ids[code.replace('-', '')] = await user(code);
  for (const t of await p.missionType.findMany()) ids[t.code] = t.id;
  ids.client01 = (
    await p.clientReference.findFirstOrThrow({
      where: { agencyId: ids.AG01 },
      orderBy: { sourceClientId: 'asc' },
    })
  ).id;
  ids.client02 = (await p.clientReference.findFirstOrThrow({ where: { agencyId: ids.AG02 } })).id;
  ids.prospect01 = (await p.prospect.findFirstOrThrow({ where: { agencyId: ids.AG01 } })).id;
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
});
afterAll(async () => teardown(ctx));

describe('Création (F-001) et idempotence', () => {
  it('un superviseur crée une mission affectée : statut, historique et audit', async () => {
    const res = await create(sup01, basePayload());
    expect(res.statusCode).toBe(201);
    const m = res.json();
    expect(m).toMatchObject({
      status: 'ASSIGNED',
      reference: expect.stringMatching(/^MIS-\d{4}-\d{6}$/),
    });
    expect(m.assignedTo.employeeCode).toBe('AGT-001');
    expect(m.statusHistory.map((h: { action: string }) => h.action)).toEqual(['plan', 'assign']);
    expect(m.assignments).toHaveLength(1);
    const audit = await ctx.prisma.auditEvent.findFirst({
      where: { action: 'MISSION_CREATED', entityId: m.id },
    });
    expect(audit).not.toBeNull();
    ids.mission = m.id;
  });

  it('un rejeu avec la même clé renvoie la même mission sans doublon', async () => {
    const key = randomUUID();
    const payload = basePayload();
    const first = await create(sup01, payload, key);
    const second = await create(sup01, payload, key);
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.json().id).toBe(first.json().id);
    expect(await ctx.prisma.mission.count({ where: { title: payload.title } })).toBe(1);
  });

  it('refuse la même clé pour une requête différente (422) et une création sans clé (400)', async () => {
    const key = randomUUID();
    await create(sup01, basePayload(), key);
    expect((await create(sup01, basePayload(), key)).statusCode).toBe(422);
    const noKey = await post(ctx.app, sup01, '/api/v1/missions', { payload: basePayload() });
    expect(noKey.statusCode).toBe(400);
  });

  it('refuse une cible d’une autre agence, sans révéler son existence', async () => {
    const res = await create(sup01, basePayload({ targetId: ids.client02 }));
    expect(res.statusCode).toBe(422);
    expect(res.json().message).toBe('Cible introuvable dans l’agence de la mission.');
  });

  it('refuse la création pour une agence hors périmètre (403)', async () => {
    const res = await create(
      sup01,
      basePayload({ agencyId: ids.AG02, targetId: ids.client02, assignedToId: undefined }),
    );
    expect(res.statusCode).toBe(403);
  });

  it('refuse d’affecter un agent d’une autre agence', async () => {
    const res = await create(sup01, basePayload({ assignedToId: ids.AGT004 }));
    expect(res.statusCode).toBe(422);
  });

  it('refuse une fin prévue antérieure au début (400, message français)', async () => {
    const res = await create(sup01, basePayload({ scheduledEndAt: inDays(3, 7) }));
    expect(res.statusCode).toBe(400);
  });

  it('refuse la planification à un agent terrain (403)', async () => {
    const res = await create(agt001, basePayload());
    expect(res.statusCode).toBe(403);
  });
});

describe('Visibilité et accès interagences (T12)', () => {
  it('l’agent affecté retrouve la mission dans sa liste ; il ne voit que ses missions', async () => {
    const res = await get(ctx.app, agt001, '/api/v1/missions?pageSize=100&sort=createdAt:desc');
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; assignedTo: { employeeCode: string } | null }[];
    expect(items.map((i) => i.id)).toContain(ids.mission);
    const mine = await ctx.prisma.mission.findMany({
      where: { id: { in: items.map((i) => i.id) } },
      select: { assignedToId: true, createdById: true },
    });
    expect(mine.every((m) => m.assignedToId === ids.AGT001 || m.createdById === ids.AGT001)).toBe(
      true,
    );
  });

  it.each([
    ['AGT-004', 'agent d’une autre agence'],
    ['AGT-002', 'agent de la même agence non affecté'],
    ['SUP-02', 'superviseur d’une autre agence'],
  ])('%s (%s) reçoit 404 en saisissant l’identifiant dans l’URL', async (code) => {
    const s = await login(ctx.app, code);
    const res = await get(ctx.app, s, `/api/v1/missions/${ids.mission}`);
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('NOT_FOUND');
  });

  it('un superviseur d’une autre agence ne peut ni annuler ni réaffecter (404)', async () => {
    const s = await login(ctx.app, 'SUP-02');
    expect(
      (
        await post(ctx.app, s, `/api/v1/missions/${ids.mission}/cancel`, {
          payload: { reason: 'Test intrusion' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await post(ctx.app, s, `/api/v1/missions/${ids.mission}/assign`, {
          payload: { agentId: ids.AGT004, reason: 'x' },
        })
      ).statusCode,
    ).toBe(404);
  });

  it('trie les missions sans date prévue en fin de liste', async () => {
    await ctx.prisma.mission.create({
      data: {
        reference: `MIS-TEST-${randomUUID()}`,
        missionTypeId: ids.RECOVERY_VISIT!,
        title: 'Mission sans date',
        agencyId: ids.AG01!,
        targetType: 'CLIENT',
        targetId: ids.client01!,
        status: 'PLANNED',
      },
    });
    const res = await get(ctx.app, sup01, '/api/v1/missions?pageSize=5');
    expect(res.json().items[0].scheduledStartAt).not.toBeNull();
  });

  it('un filtre d’agence étrangère ne renvoie aucune mission', async () => {
    const res = await get(ctx.app, sup01, `/api/v1/missions?agencyId=${ids.AG02}`);
    expect(res.json()).toMatchObject({ items: [], total: 0 });
  });

  it('un agent ne peut pas annuler une mission (403)', async () => {
    const res = await post(ctx.app, agt001, `/api/v1/missions/${ids.mission}/cancel`, {
      payload: { reason: 'Je préfère pas' },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('Affectation, report et annulation (F-002, D-003)', () => {
  it('exige un motif pour réaffecter, puis conserve l’historique', async () => {
    const noReason = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/assign`, {
      payload: { agentId: ids.AGT002 },
    });
    expect(noReason.statusCode).toBe(400);
    const res = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/assign`, {
      payload: { agentId: ids.AGT002, reason: 'Agent initial en formation' },
    });
    expect(res.statusCode).toBe(200);
    const m = res.json();
    expect(m.assignedTo.employeeCode).toBe('AGT-002');
    expect(m.assignments).toHaveLength(2);
    expect(m.assignments[0].revokedAt).not.toBeNull();
    expect(m.assignments[1]).toMatchObject({
      revokedAt: null,
      reason: 'Agent initial en formation',
    });
    expect(m.statusHistory.at(-1)).toMatchObject({
      action: 'reassign',
      reason: 'Agent initial en formation',
    });
  });

  it('l’ancien agent n’accède plus à la mission ; le nouveau l’accepte', async () => {
    expect((await get(ctx.app, agt001, `/api/v1/missions/${ids.mission}`)).statusCode).toBe(404);
    const agt002 = await login(ctx.app, 'AGT-002');
    const res = await post(ctx.app, agt002, `/api/v1/missions/${ids.mission}/accept`);
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ACCEPTED');
  });

  it('reporte avec motif et nouvelle date, puis reprogramme', async () => {
    expect(
      (await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/postpone`, { payload: {} }))
        .statusCode,
    ).toBe(400);
    const postponed = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/postpone`, {
      payload: {
        reason: 'Client en déplacement',
        scheduledStartAt: inDays(10, 8),
        scheduledEndAt: inDays(10, 9),
      },
    });
    expect(postponed.statusCode).toBe(200);
    const p = postponed.json();
    expect(p).toMatchObject({ status: 'POSTPONED', postponedReason: 'Client en déplacement' });
    expect(p.statusHistory.at(-1).previousScheduledStartAt).toBe(inDays(3, 8));
    expect(p.statusHistory.at(-1).newScheduledStartAt).toBe(inDays(10, 8));

    const res = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/reschedule`, {
      payload: { scheduledStartAt: inDays(11, 8), scheduledEndAt: inDays(11, 9) },
    });
    expect(res.json()).toMatchObject({ status: 'ASSIGNED', scheduledStartAt: inDays(11, 8) });
  });

  it('modifie une mission non démarrée et journalise la modification', async () => {
    const res = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}`, {
      method: 'PATCH',
      payload: { priority: 'HIGH', title: 'Recouvrement prioritaire' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ priority: 'HIGH', title: 'Recouvrement prioritaire' });
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'MISSION_UPDATED', entityId: ids.mission },
      }),
    ).toBe(1);
  });

  it('annule avec motif : la mission reste consultable avec son motif', async () => {
    const res = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/cancel`, {
      payload: { reason: 'Dossier soldé' },
    });
    expect(res.statusCode).toBe(200);
    const again = await get(ctx.app, sup01, `/api/v1/missions/${ids.mission}`);
    expect(again.json()).toMatchObject({
      status: 'CANCELLED',
      cancellationReason: 'Dossier soldé',
      allowedActions: [],
    });
  });

  it('refuse toute transition illégale sur une mission annulée (409) et sa modification (422)', async () => {
    const res = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}/cancel`, {
      payload: { reason: 'Encore' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('ILLEGAL_TRANSITION');
    const patch = await post(ctx.app, sup01, `/api/v1/missions/${ids.mission}`, {
      method: 'PATCH',
      payload: { title: 'Nouvel objet' },
    });
    expect(patch.statusCode).toBe(422);
  });
});

describe('Sorties spontanées (F-003, D-013)', () => {
  const spontaneous = (extra: Record<string, unknown>) =>
    basePayload({
      spontaneous: true,
      spontaneousReason: 'Client croisé sur le marché',
      assignedToId: undefined,
      scheduledStartAt: inDays(0, 10),
      scheduledEndAt: inDays(0, 11),
      ...extra,
    });

  it('type autorisé : déclarée et affectée au déclarant, démarrable directement', async () => {
    const res = await create(
      agt001,
      spontaneous({
        missionTypeId: ids.PROSPECTION_VISIT,
        targetType: 'PROSPECT',
        targetId: ids.prospect01,
      }),
    );
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      status: 'DECLARED',
      spontaneous: true,
      assignedTo: { employeeCode: 'AGT-001' },
    });
    expect(res.json().statusHistory[0]).toMatchObject({
      action: 'declare',
      reason: 'Client croisé sur le marché',
    });
  });

  it('type soumis à validation : déclarée sans affectation, en attente du superviseur', async () => {
    const res = await create(
      agt001,
      spontaneous({ missionTypeId: ids.MOBILE_SAVINGS_SUPERVISION }),
    );
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'DECLARED', assignedTo: null });
    const view = await get(ctx.app, agt001, `/api/v1/missions/${res.json().id}`);
    expect(view.statusCode).toBe(200);
    const assigned = await post(ctx.app, sup01, `/api/v1/missions/${res.json().id}/assign`, {
      payload: { agentId: ids.AGT001 },
    });
    expect(assigned.json().status).toBe('ASSIGNED');
  });

  it('exige un motif, et refuse la contre-vérification spontanée', async () => {
    expect((await create(agt001, spontaneous({ spontaneousReason: undefined }))).statusCode).toBe(
      400,
    );
    expect(
      (await create(agt001, spontaneous({ missionTypeId: ids.COUNTER_VERIFICATION }))).statusCode,
    ).toBe(422);
  });

  it('refuse la déclaration spontanée à un profil non autorisé (superviseur)', async () => {
    expect((await create(sup01, spontaneous({}))).statusCode).toBe(403);
  });
});

describe('Missions redondantes (F-005, D-010)', () => {
  it('signale sans bloquer une seconde mission sur la même cible dans la fenêtre', async () => {
    const first = await create(
      sup01,
      basePayload({ scheduledStartAt: inDays(20, 8), scheduledEndAt: inDays(20, 9) }),
    );
    const check = await get(
      ctx.app,
      sup01,
      `/api/v1/missions/duplicate-check?targetType=CLIENT&targetId=${ids.client01}&scheduledStartAt=${encodeURIComponent(inDays(21, 8))}`,
    );
    expect(check.json().items.map((d: { id: string }) => d.id)).toContain(first.json().id);
    const second = await create(
      sup01,
      basePayload({
        assignedToId: ids.AGT002,
        scheduledStartAt: inDays(21, 8),
        scheduledEndAt: inDays(21, 9),
        duplicateJustification: 'Relance distincte',
      }),
    );
    expect(second.statusCode).toBe(201);
    expect(second.json().duplicateJustification).toBe('Relance distincte');
    expect(second.json().duplicateWarnings.map((d: { id: string }) => d.id)).toContain(
      first.json().id,
    );
  });
});

describe('Calendrier (F-004) et charge des agents', () => {
  it('les compteurs du calendrier sont cohérents avec la liste et exclusifs', async () => {
    const from = inDays(-30, 0);
    const to = inDays(15, 0);
    const cal = (
      await get(
        ctx.app,
        sup01,
        `/api/v1/missions/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
    ).json();
    const { totals } = cal;
    expect(totals.total).toBe(
      totals.planned + totals.done + totals.postponed + totals.cancelled + totals.late,
    );
    const list = (
      await get(
        ctx.app,
        sup01,
        `/api/v1/missions?pageSize=1&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&status=PLANNED&status=DECLARED&status=ASSIGNED&status=ACCEPTED&status=IN_PROGRESS&status=REPORT_SUBMITTED&status=CLOSED&status=POSTPONED&status=CANCELLED`,
      )
    ).json();
    expect(totals.total).toBe(list.total);
    const late = (
      await get(
        ctx.app,
        sup01,
        `/api/v1/missions?pageSize=1&late=true&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
    ).json();
    expect(totals.late).toBe(late.total);
  });

  it('limite la période du calendrier à 62 jours', async () => {
    const res = await get(
      ctx.app,
      sup01,
      `/api/v1/missions/calendar?from=${encodeURIComponent(inDays(-90))}&to=${encodeURIComponent(inDays(0))}`,
    );
    expect(res.statusCode).toBe(400);
  });

  it('la charge des agents est limitée à l’agence du superviseur et refusée à un agent', async () => {
    const res = await get(
      ctx.app,
      sup01,
      `/api/v1/agents?from=${encodeURIComponent(inDays(-30))}&to=${encodeURIComponent(inDays(15))}`,
    );
    expect(res.statusCode).toBe(200);
    expect(
      new Set(res.json().items.map((a: { agency: { code: string } }) => a.agency.code)),
    ).toEqual(new Set(['AG-01']));
    expect(
      (
        await get(
          ctx.app,
          agt001,
          `/api/v1/agents?from=${encodeURIComponent(inDays(-30))}&to=${encodeURIComponent(inDays(15))}`,
        )
      ).statusCode,
    ).toBe(403);
  });
});

describe('Clients et prospects (lecture)', () => {
  it('un agent recherche les clients de son agence, sans accès aux autres agences', async () => {
    const res = await get(ctx.app, agt001, '/api/v1/clients?pageSize=100');
    expect(res.statusCode).toBe(200);
    expect(res.json().items.length).toBeGreaterThan(0);
    expect(
      res.json().items.every((c: { agency: { id: string } }) => c.agency.id === ids.AG01),
    ).toBe(true);
    const other = await ctx.prisma.clientReference.findFirstOrThrow({
      where: { agencyId: ids.AG01, NOT: { assignedAgentId: ids.AGT001 } },
    });
    expect((await get(ctx.app, agt001, `/api/v1/clients/${other.id}`)).statusCode).toBe(200);
    expect((await get(ctx.app, agt001, `/api/v1/clients/${ids.client02}`)).statusCode).toBe(404);
  });

  it('la fiche client reste accessible dans l’agence mais ses missions suivent leur affectation', async () => {
    // Client dédié : ni affecté à AGT-001, ni cible d'une de ses missions.
    const free = await ctx.prisma.clientReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceClientId: `CB-TEST-${randomUUID()}`,
        agencyId: ids.AG01!,
        displayName: 'Client de test (accès par mission)',
        clientType: 'PARTICULIER',
        status: 'ACTIF',
        assignedAgentId: ids.AGT002!,
      },
    });
    expect(
      (await get(ctx.app, agt001, `/api/v1/clients/${free.id}`)).json().recentMissions,
    ).toEqual([]);
    const m = await create(
      sup01,
      basePayload({
        targetId: free.id,
        scheduledStartAt: inDays(30, 8),
        scheduledEndAt: inDays(30, 9),
      }),
    );
    expect(m.statusCode).toBe(201);
    expect(
      (await get(ctx.app, agt001, `/api/v1/clients/${free.id}`))
        .json()
        .recentMissions.map((m: { id: string }) => m.id),
    ).toContain(m.json().id);
    await post(ctx.app, sup01, `/api/v1/missions/${m.json().id}/assign`, {
      payload: { agentId: ids.AGT002, reason: 'Rééquilibrage' },
    });
    expect(
      (await get(ctx.app, agt001, `/api/v1/clients/${free.id}`)).json().recentMissions,
    ).toEqual([]);
  });

  it('un superviseur lit la fiche d’un client de son agence, pas celle d’une autre agence', async () => {
    const own = await get(ctx.app, sup01, `/api/v1/clients/${ids.client01}`);
    expect(own.statusCode).toBe(200);
    expect(own.json()).toHaveProperty('locations');
    expect((await get(ctx.app, sup01, `/api/v1/clients/${ids.client02}`)).statusCode).toBe(404);
  });
});

describe('Suivi des missions', () => {
  it('les indicateurs suivent les filtres et le périmètre des listes, avec regroupement complet des statuts', async () => {
    const response = await get(ctx.app, agt001, '/api/v1/missions/board-stats');
    expect(response.statusCode, response.body).toBe(200);
    const board = response.json();
    expect(board.total).toBe(
      (await get(ctx.app, agt001, '/api/v1/missions?pageSize=1')).json().total,
    );
    expect(board.late).toBe(
      (await get(ctx.app, agt001, '/api/v1/missions?pageSize=1&late=true')).json().total,
    );
    expect(board.counts.reduce((n: number, g: { count: number }) => n + g.count, 0)).toBe(
      board.total,
    );
    const high = (await get(ctx.app, agt001, '/api/v1/missions/board-stats?priority=HIGH')).json();
    expect(high.total).toBe(
      (await get(ctx.app, agt001, '/api/v1/missions?priority=HIGH&pageSize=1')).json().total,
    );
    const foreign = await get(ctx.app, agt001, `/api/v1/missions/board-stats?agencyId=${ids.AG02}`);
    expect(foreign.json()).toMatchObject({ total: 0, late: 0, progress: null, counts: [] });
    expect((await get(ctx.app, null, '/api/v1/missions/board-stats')).statusCode).toBe(401);
    const empty = await get(
      ctx.app,
      sup01,
      `/api/v1/missions/board-stats?q=ABSENT-${randomUUID()}`,
    );
    expect(empty.json()).toMatchObject({ total: 0, progress: null });
  });
});
