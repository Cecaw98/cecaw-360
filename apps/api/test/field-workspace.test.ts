import { ROLE_PERMISSIONS } from '@cecaw/shared';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import {
  setupTestApp,
  teardown,
  login,
  get,
  post,
  type Session,
  type TestContext,
} from './helpers.js';
let ctx: TestContext;
let agent: Session;
let admin: Session;
let adf: Session;
let clientId: string;
let loanId: string;
let guaranteeId: string;
let guarantorId: string;
let foreignClient: string;
let foreignGuarantee: string;
let agency: string;
const stamp = randomUUID();
const send = (
  s: Session,
  path: string,
  payload: unknown,
  method: 'POST' | 'PATCH' | 'PUT' = 'POST',
  key?: string,
) => post(ctx.app, s, path, { payload, method, headers: key ? { 'idempotency-key': key } : {} });
beforeAll(async () => {
  ctx = await setupTestApp();
  agent = await login(ctx.app, 'AGT-001');
  admin = await login(ctx.app, 'AIT-01');
  adf = await login(ctx.app, 'ADF-01');
  agency = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  const otherAgency = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  const otherAgent = (
    await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-002' } })
  ).id;
  const createClient = async (agencyId: string, suffix: string) =>
    (
      await ctx.prisma.clientReference.create({
        data: {
          sourceSystem: 'CLOUDBANK',
          sourceClientId: `FIELD-${stamp}-${suffix}`,
          displayName: `Client fictif ${stamp} ${suffix}`,
          clientType: 'PARTICULIER',
          status: 'ACTIF',
          agencyId,
          assignedAgentId: otherAgent,
          phone: '+237 000 123 456',
        },
      })
    ).id;
  clientId = await createClient(agency, 'own');
  foreignClient = await createClient(otherAgency, 'foreign');
  const makeLoan = async (id: string, agencyId: string, suffix: string) =>
    (
      await ctx.prisma.loanReference.create({
        data: {
          sourceSystem: 'CLOUDBANK',
          sourceLoanId: `FIELD-LOAN-${stamp}-${suffix}`,
          clientId: id,
          agencyId,
          outstandingBalance: '125000.50',
          loanStatus: 'ACTIF',
          daysPastDue: 4,
          snapshotAt: new Date(),
        },
      })
    ).id;
  loanId = await makeLoan(clientId, agency, 'own');
  const fl = await makeLoan(foreignClient, otherAgency, 'foreign');
  guaranteeId = (
    await ctx.prisma.guaranteeReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceGuaranteeId: `FIELD-G-${stamp}`,
        loanId,
        guaranteeType: 'BIEN_FICTIF',
        snapshotAt: new Date(),
      },
    })
  ).id;
  foreignGuarantee = (
    await ctx.prisma.guaranteeReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceGuaranteeId: `FIELD-FG-${stamp}`,
        loanId: fl,
        guaranteeType: 'BIEN_FICTIF',
        snapshotAt: new Date(),
      },
    })
  ).id;
  guarantorId = (
    await ctx.prisma.guarantorReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceGuarantorId: `FIELD-C-${stamp}`,
        loanId,
        name: 'Caution fictive de recette',
      },
    })
  ).id;
});
afterAll(async () => teardown(ctx));
describe('clients, prêts et habilitations', () => {
  it('accorde à IT toutes les habilitations, avec accès métier limité à ses agences attribuées', async () => {
    const me = (await get(ctx.app, admin, '/api/v1/auth/me')).json();
    for (const permission of Object.values(ROLE_PERMISSIONS).flat())
      expect(me.user.permissions).toContain(permission);
    for (const path of [
      '/api/v1/missions',
      '/api/v1/reports',
      '/api/v1/admin/settings',
      `/api/v1/clients/${clientId}/loans`,
    ]) {
      const response = await get(ctx.app, admin, path);
      expect(response.statusCode, response.body).toBe(200);
    }
    const client = await ctx.prisma.clientReference.findUniqueOrThrow({
      where: { id: foreignClient },
    });
    const scope = await ctx.prisma.userAgencyScope.findFirstOrThrow({
      where: { userId: me.user.id, agencyId: client.agencyId, validTo: null },
    });
    await ctx.prisma.userAgencyScope.update({
      where: { id: scope.id },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    try {
      expect((await get(ctx.app, admin, `/api/v1/clients/${foreignClient}`)).statusCode).toBe(404);
      expect((await get(ctx.app, admin, `/api/v1/clients/${foreignClient}/loans`)).statusCode).toBe(
        404,
      );
    } finally {
      await ctx.prisma.userAgencyScope.update({ where: { id: scope.id }, data: { validTo: null } });
    }
  });

  it('recherche les clients de son agence même affectés à un autre agent, mais refuse une autre agence', async () => {
    const rows = await get(
      ctx.app,
      agent,
      `/api/v1/clients?q=${encodeURIComponent('FIELD-' + stamp + '-own')}`,
    );
    expect(rows.statusCode).toBe(200);
    expect(rows.json().items.some((c: { id: string }) => c.id === clientId)).toBe(true);
    expect((await get(ctx.app, agent, `/api/v1/clients/${foreignClient}`)).statusCode).toBe(404);
    expect((await get(ctx.app, agent, `/api/v1/clients/${foreignClient}/loans`)).statusCode).toBe(
      404,
    );
  });
  it('consulte le prêt, ses garanties et cautions, avec montants décimaux et source', async () => {
    const res = await get(ctx.app, agent, `/api/v1/clients/${clientId}/loans`);
    expect(res.statusCode, res.body).toBe(200);
    const l = res.json().items[0];
    expect(l.id).toBe(loanId);
    expect(l.outstandingBalance).toBe('125000.5');
    expect(l.sourceSystem).toBe('CLOUDBANK');
    expect(l.guarantees[0].id).toBe(guaranteeId);
    expect(l.guarantors[0].id).toBe(guarantorId);
  });
  it('ajoute cinq lieux liés, sans doublon et sans création partielle si un propriétaire étranger est glissé dans le lot', async () => {
    const location = (ownerType: string, ownerId: string, locationType: string) => ({
      ownerType,
      ownerId,
      locationType,
      addressText: 'Adresse fictive de recette',
      gps: {
        latitude: 4.05,
        longitude: 9.7,
        accuracyMeters: 12,
        capturedAtDevice: new Date().toISOString(),
      },
    });
    const body = {
      recordedAtDevice: new Date().toISOString(),
      locations: [
        location('CLIENT', clientId, 'HOME'),
        location('CLIENT', clientId, 'BUSINESS'),
        location('GUARANTEE', guaranteeId, 'GUARANTEE'),
        location('GUARANTOR', guarantorId, 'GUARANTOR_HOME'),
        location('GUARANTOR', guarantorId, 'BUSINESS'),
      ],
    };
    const key = randomUUID();
    const path = `/api/v1/clients/${clientId}/locations`;
    const res = await send(agent, path, body, 'POST', key);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().items).toHaveLength(5);
    expect((await send(agent, path, body, 'POST', key)).statusCode).toBe(201);
    const ids = [clientId, guaranteeId, guarantorId];
    expect(await ctx.prisma.location.count({ where: { ownerId: { in: ids } } })).toBe(5);
    expect(
      (
        await send(
          agent,
          path,
          {
            ...body,
            locations: [
              location('CLIENT', clientId, 'HOME'),
              location('GUARANTEE', foreignGuarantee, 'GUARANTEE'),
            ],
          },
          'POST',
          randomUUID(),
        )
      ).statusCode,
    ).toBe(404);
    expect(await ctx.prisma.location.count({ where: { ownerId: { in: ids } } })).toBe(5);
  });
  it('la matrice présente tout le catalogue, seul l’IT peut modifier, tout droit du catalogue est attribuable (D-039) ; effet immédiat et conflit de révision', async () => {
    const path = '/api/v1/admin/roles/AGENT_TERRAIN';
    const matrix = (await get(ctx.app, admin, path)).json();
    const catalogSize = await ctx.prisma.permission.count();
    expect(matrix.permissions).toHaveLength(catalogSize);
    expect(
      matrix.permissions.find((p: { code: string }) => p.code === 'user:manage:AGENCY'),
    ).toMatchObject({ granted: false, reference: false });
    const granted = matrix.permissions
      .filter((p: { granted: boolean }) => p.granted)
      .map((p: { code: string }) => p.code);
    const body = {
      permissionCodes: granted.filter(
        (c: string) => !['location:create:AGENCY', 'location:read:AGENCY'].includes(c),
      ),
      expectedRevision: matrix.revision,
      reason: 'Test de révocation terrain',
    };
    expect((await send(adf, path + '/permissions', body, 'PUT')).statusCode).toBe(403);
    const updated = await send(admin, path + '/permissions', body, 'PUT');
    expect(updated.statusCode, updated.body).toBe(200);
    let revision: string = updated.json().revision;
    try {
      expect((await get(ctx.app, agent, `/api/v1/clients/${clientId}`)).json().locations).toEqual(
        [],
      );
      const hidden = (await get(ctx.app, agent, `/api/v1/clients/${clientId}/loans`)).json();
      expect(
        hidden.items
          .flatMap(
            (l: {
              guarantees: { locations: unknown[] }[];
              guarantors: { locations: unknown[] }[];
            }) => [...l.guarantees, ...l.guarantors],
          )
          .flatMap((g: { locations: unknown[] }) => g.locations),
      ).toEqual([]);
      expect(
        (
          await send(
            agent,
            `/api/v1/clients/${clientId}/locations`,
            {
              recordedAtDevice: new Date().toISOString(),
              locations: [
                {
                  ownerType: 'CLIENT',
                  ownerId: clientId,
                  locationType: 'HOME',
                  addressText: 'Adresse fictive',
                },
              ],
            },
            'POST',
            randomUUID(),
          )
        ).statusCode,
      ).toBe(403);
      expect((await send(admin, path + '/permissions', body, 'PUT')).statusCode).toBe(409);
      const extended = await send(
        admin,
        path + '/permissions',
        {
          ...body,
          expectedRevision: revision,
          permissionCodes: [...body.permissionCodes, 'user:manage:AGENCY'],
        },
        'PUT',
      );
      expect(extended.statusCode, extended.body).toBe(200);
      revision = extended.json().revision;
      expect(
        extended.json().permissions.find((p: { code: string }) => p.code === 'user:manage:AGENCY'),
      ).toMatchObject({ granted: true, reference: false });
      expect(
        (
          await send(
            admin,
            path + '/permissions',
            {
              ...body,
              expectedRevision: revision,
              permissionCodes: [...body.permissionCodes, 'inconnu:read:GLOBAL'],
            },
            'PUT',
          )
        ).statusCode,
      ).toBe(422);
    } finally {
      expect(
        (
          await send(
            admin,
            path + '/permissions',
            {
              ...body,
              expectedRevision: revision,
              permissionCodes: granted,
              reason: 'Restauration du profil de recette',
            },
            'PUT',
          )
        ).statusCode,
      ).toBe(200);
    }
    const own = (await get(ctx.app, admin, '/api/v1/admin/roles/ADMIN_IT')).json();
    expect(own.editable).toBe(true);
    expect(
      (await get(ctx.app, admin, '/api/v1/admin/roles'))
        .json()
        .items.find((r: { code: string }) => r.code === 'ADMIN_IT').editable,
    ).toBe(true);
    const ownCodes = own.permissions
      .filter((p: { granted: boolean }) => p.granted)
      .map((p: { code: string }) => p.code);
    const reduced = await send(
      admin,
      '/api/v1/admin/roles/ADMIN_IT/permissions',
      {
        permissionCodes: ownCodes.filter((c: string) => c !== 'import:execute:AGENCY'),
        expectedRevision: own.revision,
        reason: 'Retrait du droit import de recette',
      },
      'PUT',
    );
    expect(reduced.statusCode, reduced.body).toBe(200);
    try {
      expect(
        reduced.json().permissions.find((p: { code: string }) => p.code === 'import:execute:AGENCY')
          .granted,
      ).toBe(false);
      expect((await get(ctx.app, admin, '/api/v1/admin/roles/ADMIN_IT')).statusCode).toBe(200);
      expect(
        (
          await send(
            adf,
            '/api/v1/admin/roles/ADMIN_IT/permissions',
            {
              permissionCodes: ownCodes,
              expectedRevision: reduced.json().revision,
              reason: 'Modification non autorisée',
            },
            'PUT',
          )
        ).statusCode,
      ).toBe(403);
    } finally {
      expect(
        (
          await send(
            admin,
            '/api/v1/admin/roles/ADMIN_IT/permissions',
            {
              permissionCodes: ownCodes,
              expectedRevision: reduced.json().revision,
              reason: 'Restauration des droits IT',
            },
            'PUT',
          )
        ).statusCode,
      ).toBe(200);
    }

    expect(
      (
        await send(
          admin,
          '/api/v1/admin/roles/ADMIN_IT/permissions',
          {
            permissionCodes: [],
            expectedRevision: own.revision,
            reason: 'Essai de retrait des droits essentiels',
          },
          'PUT',
        )
      ).statusCode,
    ).toBe(422);
  });
  it('modifie les coordonnées et réinitialise le mot de passe sans le journaliser, en révoquant les sessions', async () => {
    const created = await send(admin, '/api/v1/admin/users', {
      employeeCode: `FW-${stamp.slice(0, 10).toUpperCase()}`,
      firstName: 'Fictif',
      lastName: 'Recette',
      email: `${stamp}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: agency,
      scopeAgencyIds: [agency],
    });
    expect(created.statusCode, created.body).toBe(201);
    const u = created.json().user;
    const session = await login(ctx.app, u.employeeCode, created.json().temporaryPassword);
    const profile = await send(
      admin,
      `/api/v1/admin/users/${u.id}/profile`,
      {
        firstName: u.firstName,
        lastName: 'Recette modifiée',
        email: u.email,
        phone: '+237 000 456 789',
        expectedUpdatedAt: (await get(ctx.app, admin, `/api/v1/admin/users/${u.id}`)).json()
          .updatedAt,
        reason: 'Correction de coordonnées fictives',
      },
      'PATCH',
    );
    expect(profile.statusCode, profile.body).toBe(200);
    expect(profile.json().phone).toBe('+237 000 456 789');
    const reset = await send(admin, `/api/v1/admin/users/${u.id}/reset-password`, {
      reason: 'Réinitialisation de recette',
    });
    expect(reset.statusCode, reset.body).toBe(200);
    expect(reset.headers['cache-control']).toBe('no-store');
    expect((await get(ctx.app, session, '/api/v1/auth/me')).statusCode).toBe(401);
    await login(ctx.app, u.employeeCode, reset.json().temporaryPassword);
    const audit = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { entityId: u.id, action: 'USER_PASSWORD_RESET' },
    });
    expect(
      JSON.stringify({ before: audit.beforeJson, after: audit.afterJson, reason: audit.reason }),
    ).not.toContain(reset.json().temporaryPassword);
  });
  it('filtre et agrège le portefeuille autorisé, relie chaque garantie au bon dossier et audite les consultations', async () => {
    const qs = `?q=${encodeURIComponent(stamp)}`;
    const list = await get(ctx.app, agent, `/api/v1/portfolio/loans${qs}`);
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().total).toBe(1);
    expect(list.json().items[0]).toMatchObject({ id: loanId, client: { id: clientId } });
    const stats = await get(ctx.app, agent, `/api/v1/portfolio/stats${qs}`);
    expect(stats.statusCode, stats.body).toBe(200);
    expect(stats.json()).toMatchObject({ total: 1, late: 1, outstandingBalance: '125000.5' });
    expect(
      (await get(ctx.app, agent, `/api/v1/portfolio/stats${qs}&status=INTROUVABLE`)).json(),
    ).toMatchObject({ total: 0, outstandingBalance: null });
    const foreign = await ctx.prisma.guaranteeReference.findUniqueOrThrow({
      where: { id: foreignGuarantee },
    });
    expect(
      (await get(ctx.app, agent, `/api/v1/portfolio/loans/${foreign.loanId}`)).statusCode,
    ).toBe(404);
    expect((await get(ctx.app, adf, '/api/v1/portfolio/loans')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/portfolio/loans')).statusCode).toBe(401);
    const detail = await get(ctx.app, agent, `/api/v1/portfolio/loans/${loanId}`);
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json()).toMatchObject({ id: loanId, client: { id: clientId } });
    expect(detail.json().guarantees.map((g: { id: string }) => g.id)).toEqual([guaranteeId]);
    expect(detail.json().guarantors.map((g: { id: string }) => g.id)).toEqual([guarantorId]);
    const second = await ctx.prisma.loanReference.create({
      data: {
        clientId,
        agencyId: agency,
        sourceSystem: 'CLOUDBANK',
        sourceLoanId: `SECOND-${stamp}`,
        outstandingBalance: '42.01',
        loanStatus: 'SAIN',
        daysPastDue: 0,
        snapshotAt: new Date('2020-01-01T00:00:00Z'),
      },
    });
    const secondDetail = await get(ctx.app, agent, `/api/v1/portfolio/loans/${second.id}`);
    expect(secondDetail.statusCode, secondDetail.body).toBe(200);
    expect(secondDetail.json()).toMatchObject({
      id: second.id,
      outstandingBalance: '42.01',
      guarantees: [],
      guarantors: [],
    });
    expect(
      (await get(ctx.app, agent, `/api/v1/portfolio/stats${qs}&late=false`)).json(),
    ).toMatchObject({ total: 1, late: 0, outstandingBalance: '42.01' });
    expect(
      await ctx.prisma.auditEvent.count({
        where: { actorId: agent.body.user.id, action: 'PORTFOLIO_READ' },
      }),
    ).toBeGreaterThan(0);
  });
});
