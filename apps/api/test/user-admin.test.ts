// Administration minimale des utilisateurs et journal d'audit (F-023, §5.3, §5.5, D-030).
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
let ait: Session;
let adf: Session;
let sup: Session;
let dg: Session;
let ctl: Session;
let ag01: string;
let ag02: string;

const run = randomUUID().slice(0, 6).toUpperCase();
const send = (s: Session | null, url: string, payload: unknown, method: 'POST' | 'PUT' = 'POST') =>
  post(ctx.app, s, url, { payload, method });

async function createAgent(n: number) {
  const res = await send(ait, '/api/v1/admin/users', {
    firstName: 'Test',
    lastName: `Agent ${n}`,
    email: `tst-${run.toLowerCase()}-${n}@demo.cecaw.invalid`,
    roles: ['AGENT_TERRAIN'],
    agencyId: ag01,
    scopeAgencyIds: [ag01],
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { user: { id: string; employeeCode: string }; temporaryPassword: string };
}

beforeAll(async () => {
  ctx = await setupTestApp();
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  ait = await login(ctx.app, 'AIT-01');
  adf = await login(ctx.app, 'ADF-01');
  sup = await login(ctx.app, 'SUP-01');
  dg = await login(ctx.app, 'DG-01');
  ctl = await login(ctx.app, 'CTL-01');
});
afterAll(async () => teardown(ctx));

describe('administration des utilisateurs', () => {
  it('liste selon le périmètre ; modification réservée à l’administrateur IT', async () => {
    const all = await get(ctx.app, ait, '/api/v1/admin/users?pageSize=100');
    expect(all.statusCode).toBe(200);
    const codes = all.json().items.map((u: { employeeCode: string }) => u.employeeCode);
    expect(codes).toEqual(expect.arrayContaining(['DG-01', 'SUP-01', 'SUP-02']));
    const self = all
      .json()
      .items.find((u: { employeeCode: string }) => u.employeeCode === 'AIT-01');
    expect(self.manageable).toBe(false);

    // Superviseur : uniquement les comptes entièrement dans son agence (pas les transverses).
    const own = await get(ctx.app, sup, '/api/v1/admin/users?pageSize=100');
    const ownCodes = own.json().items.map((u: { employeeCode: string }) => u.employeeCode);
    expect(ownCodes).toContain('AGT-001');
    expect(ownCodes).not.toContain('SUP-02');
    expect(ownCodes).not.toContain('DG-01');
    expect(own.json().items.every((u: { manageable: boolean }) => !u.manageable)).toBe(true);

    expect((await get(ctx.app, adf, '/api/v1/admin/users')).statusCode).toBe(200);
    expect((await get(ctx.app, dg, '/api/v1/admin/users')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/admin/users')).statusCode).toBe(401);
    const sup02 = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'SUP-02' } });
    expect((await get(ctx.app, sup, `/api/v1/admin/users/${sup02.id}`)).statusCode).toBe(404);
  });

  it('création : mot de passe provisoire utilisable, jamais journalisé ; doublons et règles', async () => {
    const created = await createAgent(1);
    expect(created.user.employeeCode).toMatch(/^EMP-\d{6,}$/);
    expect(created.temporaryPassword).toHaveLength(16);
    const session = await login(ctx.app, created.user.employeeCode, created.temporaryPassword);
    expect(session.cookies).toBeTruthy();
    const ev = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { action: 'USER_CREATED', entityId: created.user.id },
    });
    expect(JSON.stringify(ev.afterJson)).not.toContain(created.temporaryPassword);
    expect(ev.agencyId).toBe(ag01);

    const suppliedCode = await send(ait, '/api/v1/admin/users', {
      employeeCode: 'EMP-999999',
      firstName: 'X',
      lastName: 'Y',
      email: `autre-${run.toLowerCase()}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: ag01,
      scopeAgencyIds: [ag01],
    });
    expect(suppliedCode.statusCode).toBe(400);

    const duplicateEmail = await send(ait, '/api/v1/admin/users', {
      firstName: 'X',
      lastName: 'Y',
      email: `tst-${run.toLowerCase()}-1@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: ag01,
      scopeAgencyIds: [ag01],
    });
    expect(duplicateEmail.statusCode).toBe(409);

    // Rôle limité à « sa propre agence » sans agence de rattachement : refusé.
    const noHome = await send(ait, '/api/v1/admin/users', {
      firstName: 'X',
      lastName: 'Y',
      email: `nh-${run.toLowerCase()}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: null,
      scopeAgencyIds: [ag01],
    });
    expect(noHome.statusCode).toBe(422);
    expect(noHome.json().details).toEqual({ reason: 'HOME_AGENCY_REQUIRED' });

    // Agence de rattachement absente du périmètre : refus de validation.
    const incoherent = await send(ait, '/api/v1/admin/users', {
      firstName: 'X',
      lastName: 'Y',
      email: `ic-${run.toLowerCase()}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: ag01,
      scopeAgencyIds: [ag02],
    });
    expect(incoherent.statusCode).toBe(400);

    const notAllowed = await send(adf, '/api/v1/admin/users', {
      firstName: 'X',
      lastName: 'Y',
      email: `af-${run.toLowerCase()}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: ag01,
      scopeAgencyIds: [ag01],
    });
    expect(notAllowed.statusCode).toBe(403);
  });

  it('attribue automatiquement des matricules croissants et refuse un matricule fourni', async () => {
    const first = await createAgent(100);
    const second = await createAgent(101);
    expect(first.user.employeeCode).toMatch(/^EMP-\d{6,}$/);
    expect(second.user.employeeCode).toMatch(/^EMP-\d{6,}$/);
    expect(Number(second.user.employeeCode.slice(4))).toBeGreaterThan(
      Number(first.user.employeeCode.slice(4)),
    );

    const supplied = await send(ait, '/api/v1/admin/users', {
      employeeCode: 'EMP-999999',
      firstName: 'Test',
      lastName: 'Matricule fourni',
      email: `supplied-${run.toLowerCase()}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: ag01,
      scopeAgencyIds: [ag01],
    });
    expect(supplied.statusCode).toBe(400);
  });

  it('désactivation : sessions révoquées immédiatement ; réactivation motivée', async () => {
    const { user, temporaryPassword } = await createAgent(2);
    const victim = await login(ctx.app, user.employeeCode, temporaryPassword);
    expect((await get(ctx.app, victim, '/api/v1/auth/me')).statusCode).toBe(200);

    const noReason = await send(ait, `/api/v1/admin/users/${user.id}/deactivate`, { reason: '' });
    expect(noReason.statusCode).toBe(400);
    const off = await send(ait, `/api/v1/admin/users/${user.id}/deactivate`, {
      reason: 'Départ de l’agence (test)',
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json().active).toBe(false);
    expect((await get(ctx.app, victim, '/api/v1/auth/me')).statusCode).toBe(401);
    expect(
      await ctx.prisma.refreshSession.count({ where: { userId: user.id, revokedAt: null } }),
    ).toBe(0);
    const relogin = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: user.employeeCode, password: temporaryPassword },
    });
    expect(relogin.statusCode).toBe(401);

    const twice = await send(ait, `/api/v1/admin/users/${user.id}/deactivate`, {
      reason: 'Encore une fois',
    });
    expect(twice.statusCode).toBe(409);

    const on = await send(ait, `/api/v1/admin/users/${user.id}/reactivate`, {
      reason: 'Retour dans l’agence (test)',
    });
    expect(on.json().active).toBe(true);
    await login(ctx.app, user.employeeCode, temporaryPassword);
    const events = await ctx.prisma.auditEvent.findMany({
      where: { entityId: user.id, action: { in: ['USER_DEACTIVATED', 'USER_REACTIVATED'] } },
      orderBy: { sequence: 'asc' },
    });
    expect(events.map((e) => e.action)).toEqual(['USER_DEACTIVATED', 'USER_REACTIVATED']);
    expect(events[0]!.reason).toBe('Départ de l’agence (test)');
    expect(events[0]!.afterJson).toMatchObject({ active: false, sessionsRevoked: 1 });
  });

  it('rôles : effet immédiat sur les droits, motif obligatoire, audité', async () => {
    const { user, temporaryPassword } = await createAgent(3);
    const s = await login(ctx.app, user.employeeCode, temporaryPassword);
    expect((await get(ctx.app, s, '/api/v1/dashboard/kpis?codes=K01')).statusCode).toBe(403);
    const res = await send(
      ait,
      `/api/v1/admin/users/${user.id}/roles`,
      { roles: ['SUPERVISEUR'], reason: 'Promotion superviseur (test)' },
      'PUT',
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().roles).toEqual(['SUPERVISEUR']);
    // Même session : les droits sont relus à chaque requête.
    expect((await get(ctx.app, s, '/api/v1/dashboard/kpis?codes=K01')).statusCode).toBe(200);
    const ev = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { entityId: user.id, action: 'USER_ROLES_CHANGED' },
    });
    expect(ev).toMatchObject({
      beforeJson: { roles: ['AGENT_TERRAIN'] },
      afterJson: { roles: ['SUPERVISEUR'] },
      reason: 'Promotion superviseur (test)',
    });
  });

  it('périmètre : historisé (jamais effacé), effet immédiat', async () => {
    const { user, temporaryPassword } = await createAgent(4);
    const s = await login(ctx.app, user.employeeCode, temporaryPassword);
    const res = await send(
      ait,
      `/api/v1/admin/users/${user.id}/scope`,
      { agencyId: ag02, scopeAgencyIds: [ag02], reason: 'Mutation à AG-02 (test)' },
      'PUT',
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      agency: { code: 'AG-02' },
      scopeAgencies: [{ code: 'AG-02' }],
    });
    const scopes = await ctx.prisma.userAgencyScope.findMany({ where: { userId: user.id } });
    expect(scopes).toHaveLength(2);
    expect(scopes.find((x) => x.agencyId === ag01)!.validTo).not.toBeNull();
    expect(scopes.find((x) => x.agencyId === ag02)!.validTo).toBeNull();
    const me = await get(ctx.app, s, '/api/v1/auth/me');
    expect(me.json().user.agency.code).toBe('AG-02');
  });

  it('aucune modification de son propre compte ; aucun élargissement hors périmètre', async () => {
    const self = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AIT-01' } });
    const res = await send(ait, `/api/v1/admin/users/${self.id}/deactivate`, {
      reason: 'Auto-désactivation',
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().details).toEqual({ reason: 'SELF_MODIFICATION' });

    // Administrateur restreint à AG-01 : un compte d'AG-02 est introuvable, AG-02 inattribuable.
    const { user } = await createAgent(5);
    const scope = await ctx.prisma.userAgencyScope.findFirstOrThrow({
      where: { userId: self.id, agencyId: ag02, validTo: null },
    });
    await ctx.prisma.userAgencyScope.update({
      where: { id: scope.id },
      data: { validTo: new Date() },
    });
    try {
      const restricted = await login(ctx.app, 'AIT-01');
      const widen = await send(
        restricted,
        `/api/v1/admin/users/${user.id}/scope`,
        { agencyId: ag01, scopeAgencyIds: [ag01, ag02], reason: 'Élargissement (test)' },
        'PUT',
      );
      expect(widen.statusCode).toBe(403);
      const sup02 = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'SUP-02' } });
      const foreign = await send(restricted, `/api/v1/admin/users/${sup02.id}/deactivate`, {
        reason: 'Hors périmètre (test)',
      });
      expect(foreign.statusCode).toBe(404);
      // Un compte transverse (DG) déborde du périmètre restreint : introuvable.
      const dgUser = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'DG-01' } });
      expect((await get(ctx.app, restricted, `/api/v1/admin/users/${dgUser.id}`)).statusCode).toBe(
        404,
      );
    } finally {
      await ctx.prisma.userAgencyScope.update({ where: { id: scope.id }, data: { validTo: null } });
    }
  });
});

describe('journal d’audit', () => {
  it('lecture filtrée, chaîne intègre ; refusée sans permission', async () => {
    const res = await get(ctx.app, ctl, '/api/v1/audit/events?action=USER_CREATED&pageSize=5');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().total).toBeGreaterThan(0);
    expect(res.json().items[0]).toMatchObject({ action: 'USER_CREATED', entityType: 'User' });

    const integrity = await get(ctx.app, ait, '/api/v1/audit/integrity');
    expect(integrity.json()).toMatchObject({ valid: true, brokenAt: null });
    expect((await get(ctx.app, ait, '/api/v1/audit/actions')).json().items).toContain(
      'USER_CREATED',
    );

    expect((await get(ctx.app, sup, '/api/v1/audit/events')).statusCode).toBe(403);
    expect((await get(ctx.app, dg, '/api/v1/audit/events')).statusCode).toBe(403);
  });

  it('un lecteur limité à une agence ne voit ni les autres agences ni les événements sans agence', async () => {
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'CTL-01' } });
    const closed = await ctx.prisma.userAgencyScope.findMany({
      where: { userId: user.id, agencyId: { not: ag01 }, validTo: null },
    });
    await ctx.prisma.userAgencyScope.updateMany({
      where: { id: { in: closed.map((c) => c.id) } },
      data: { validTo: new Date() },
    });
    try {
      const restricted = await login(ctx.app, 'CTL-01');
      const res = await get(ctx.app, restricted, '/api/v1/audit/events?pageSize=100');
      expect(res.statusCode).toBe(200);
      const items = res.json().items as { agency: { id: string } | null }[];
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((e) => e.agency?.id === ag01)).toBe(true);
      const foreign = await get(ctx.app, restricted, `/api/v1/audit/events?agencyId=${ag02}`);
      expect(foreign.json().total).toBe(0);
    } finally {
      await ctx.prisma.userAgencyScope.updateMany({
        where: { id: { in: closed.map((c) => c.id) } },
        data: { validTo: null },
      });
    }
  });
});
