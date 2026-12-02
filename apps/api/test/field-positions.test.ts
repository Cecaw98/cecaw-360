// Positions ponctuelles des agents (D-042) : dernière position et parcours reconstitué à partir
// des seuls relevés existants, encadrement uniquement, filtrés par agence, journalisés.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let sup01: Session;
let agent: Session;
let dg: Session;
let ag01: string;
let ag02: string;

interface Latest {
  staleAfterMinutes: number;
  items: {
    agent: { id: string };
    position: {
      missionId: string;
      recordedAtDevice: string;
      source: string;
      deviceId: string | null;
    };
    ageMinutes: number;
    stale: boolean;
  }[];
}

beforeAll(async () => {
  ctx = await setupTestApp();
  sup01 = await login(ctx.app, 'SUP-01');
  agent = await login(ctx.app, 'AGT-001');
  dg = await login(ctx.app, 'DG-01');
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
});
afterAll(async () => teardown(ctx));

const missionAgency = async (id: string) =>
  (await ctx.prisma.mission.findUniqueOrThrow({ where: { id }, select: { agencyId: true } }))
    .agencyId;

describe('Dernière position connue (D-042)', () => {
  it('superviseur : seulement des relevés de ses agences, ancienneté et seuil cohérents', async () => {
    const res = await get(ctx.app, sup01, '/api/v1/field-positions/latest?days=30');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const body: Latest = res.json();
    expect(body.items.length).toBeGreaterThan(0);
    expect(new Set(body.items.map((i) => `${i.agent.id}:${i.position.deviceId}`)).size).toBe(
      body.items.length,
    );
    for (const i of body.items) {
      expect(await missionAgency(i.position.missionId)).toBe(ag01);
      expect(i.stale).toBe(i.ageMinutes > body.staleAfterMinutes);
    }
  });

  it('refus : agent terrain sans droit (403), agence hors périmètre (403), sans session (401)', async () => {
    expect((await get(ctx.app, agent, '/api/v1/field-positions/latest')).statusCode).toBe(403);
    expect(
      (await get(ctx.app, sup01, `/api/v1/field-positions/latest?agencyId=${ag02}`)).statusCode,
    ).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/field-positions/latest')).statusCode).toBe(401);
  });
});

describe('Parcours reconstitué (D-042)', () => {
  const period = () => {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 86_400_000);
    return `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
  };

  it('relevés de l’agent dans l’ordre du terminal, segments à vol d’oiseau, audit', async () => {
    const latest: Latest = (
      await get(ctx.app, sup01, '/api/v1/field-positions/latest?days=30')
    ).json();
    const agentId = latest.items[0]!.agent.id;
    const res = await get(
      ctx.app,
      sup01,
      `/api/v1/field-positions/itinerary?agentId=${agentId}&${period()}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const it = res.json();
    expect(it.notice).toMatch(/pas le chemin réellement emprunté/);
    expect(it.points.length).toBeGreaterThan(0);
    expect(
      it.points
        .filter((p: { source: string }) => p.source === 'EVIDENCE_PHOTO')
        .every((p: { deviceId: string | null }) => p.deviceId === null),
    ).toBe(true);
    const times = it.points.map((p: { recordedAtDevice: string }) =>
      Date.parse(p.recordedAtDevice),
    );
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(it.points[0].legMeters).toBeNull();
    expect(it.summary.straightLineMeters).toBe(
      it.points.reduce((s: number, p: { legMeters: number | null }) => s + (p.legMeters ?? 0), 0),
    );
    for (const p of it.points.slice(0, 20)) expect(await missionAgency(p.missionId)).toBe(ag01);
    expect(
      await ctx.prisma.auditEvent.count({
        where: { action: 'FIELD_ITINERARY_READ', entityId: agentId },
      }),
    ).toBeGreaterThan(0);
  });

  it('agent d’une autre agence : 404 ; période invalide : 400', async () => {
    const other = await ctx.prisma.user.findFirstOrThrow({
      where: { agencyId: ag02, employeeCode: { startsWith: 'AGT-' } },
    });
    expect(
      (
        await get(
          ctx.app,
          sup01,
          `/api/v1/field-positions/itinerary?agentId=${other.id}&${period()}`,
        )
      ).statusCode,
    ).toBe(404);
    // La direction, transverse, y accède.
    expect(
      (await get(ctx.app, dg, `/api/v1/field-positions/itinerary?agentId=${other.id}&${period()}`))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await get(
          ctx.app,
          sup01,
          `/api/v1/field-positions/itinerary?agentId=${other.id}&from=2026-01-01T00:00:00Z&to=2026-06-01T00:00:00Z`,
        )
      ).statusCode,
    ).toBe(400);
  });
});

it('sépare les terminaux d’un agent, ne déduit pas un appareil et compte le GPS de sortie', async () => {
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-001' } });
  const target = await ctx.prisma.clientReference.findFirstOrThrow({ where: { agencyId: ag01 } });
  const type = await ctx.prisma.missionType.findUniqueOrThrow({
    where: { code: 'RECOVERY_VISIT' },
  });
  const params = `agentId=${user.id}&from=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 3600000).toISOString())}`;
  const before = (await get(ctx.app, sup01, '/api/v1/field-positions/itinerary?' + params)).json();
  const ids: string[] = [];
  try {
    for (const deviceId of ['test-distinct-a', 'test-distinct-b']) {
      const m = await ctx.prisma.mission.create({
        data: {
          reference: `TERM-${deviceId}-${Date.now()}`,
          title: 'Position fictive',
          agencyId: ag01,
          missionTypeId: type.id,
          targetType: 'CLIENT',
          targetId: target.id,
          assignedToId: user.id,
        },
      });
      ids.push(m.id);
      await ctx.prisma.visit.create({
        data: {
          missionId: m.id,
          agentId: user.id,
          deviceId,
          checkInAtDevice: new Date(Date.now() - 600000),
          checkInGpsUnavailableReason: 'POSITION_UNAVAILABLE',
          checkOutAtDevice: new Date(Date.now() - 300000),
          checkOutLatitude: 4.05,
          checkOutLongitude: 9.7,
          checkOutAccuracyMeters: 12,
        },
      });
    }
    const response = await get(ctx.app, sup01, '/api/v1/field-positions/latest?days=1');
    expect(response.statusCode, response.body).toBe(200);
    const rows = response
      .json()
      .items.filter((r: { position: { deviceId: string | null } }) =>
        r.position.deviceId?.startsWith('test-distinct-'),
      );
    expect(rows).toHaveLength(2);
    expect(rows.every((r: { device: unknown }) => r.device === null)).toBe(true);
    const after = (await get(ctx.app, sup01, '/api/v1/field-positions/itinerary?' + params)).json();
    expect(after.summary.visitsWithoutGps).toBe(before.summary.visitsWithoutGps);
    expect(after.summary.visits).toBe(before.summary.visits + 2);
    const agents = (await get(ctx.app, sup01, '/api/v1/field-positions/agents')).json();
    expect(agents.items.some((a: { employeeCode: string }) => a.employeeCode === 'AGT-002')).toBe(
      true,
    );
    expect(agents.items.some((a: { employeeCode: string }) => a.employeeCode === 'AGT-004')).toBe(
      false,
    );
  } finally {
    await ctx.prisma.visit.deleteMany({ where: { missionId: { in: ids } } });
    await ctx.prisma.mission.deleteMany({ where: { id: { in: ids } } });
  }
});
