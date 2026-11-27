// Contrôle d'accès par profil ET par périmètre d'agence (règle 1, §5.6, T12).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { get, login, setupTestApp, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
let agencyId: (code: string) => string;

beforeAll(async () => {
  ctx = await setupTestApp();
  const agencies = await ctx.prisma.agency.findMany();
  agencyId = (code) => agencies.find((a) => a.code === code)!.id;
});
afterAll(async () => teardown(ctx));

const codes = (items: { code: string }[]) => items.map((i) => i.code).sort();

describe('Agences et zones', () => {
  it('un agent ne voit que sa propre agence', async () => {
    const s = await login(ctx.app, 'AGT-001');
    const res = await get(ctx.app, s, '/api/v1/agencies');
    expect(res.statusCode).toBe(200);
    expect(codes(res.json().items)).toEqual(['AG-01']);
  });

  it("un agent ne peut pas lire une autre agence en changeant l'identifiant dans l'URL (404)", async () => {
    const s = await login(ctx.app, 'AGT-001');
    const res = await get(ctx.app, s, `/api/v1/agencies/${agencyId('AG-02')}`);
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('NOT_FOUND');
    expect((await get(ctx.app, s, `/api/v1/agencies/${agencyId('AG-01')}`)).statusCode).toBe(200);
  });

  it('un filtre de zone sur une autre agence ne renvoie rien (intersection avec le périmètre)', async () => {
    const s = await login(ctx.app, 'AGT-001');
    const res = await get(ctx.app, s, `/api/v1/zones?agencyId=${agencyId('AG-02')}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toEqual([]);
    const own = await get(ctx.app, s, '/api/v1/zones');
    expect(new Set(own.json().items.map((z: { agencyId: string }) => z.agencyId))).toEqual(
      new Set([agencyId('AG-01')]),
    );
  });

  it('un responsable régional ne voit que les agences de sa région', async () => {
    const s = await login(ctx.app, 'RR-01');
    expect(codes((await get(ctx.app, s, '/api/v1/agencies')).json().items)).toEqual([
      'AG-01',
      'AG-02',
    ]);
  });

  it('la Direction voit les six agences, car son périmètre les liste explicitement', async () => {
    const s = await login(ctx.app, 'DG-01');
    expect((await get(ctx.app, s, '/api/v1/agencies')).json().items).toHaveLength(6);
  });

  it("le retrait d'une agence du périmètre retire l'accès, quel que soit le rôle", async () => {
    const dg = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'DG-02' } });
    const scope = await ctx.prisma.userAgencyScope.findFirstOrThrow({
      where: { userId: dg.id, agencyId: agencyId('AG-06') },
    });
    await ctx.prisma.userAgencyScope.update({
      where: { id: scope.id },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    try {
      const s = await login(ctx.app, 'DG-02');
      const res = await get(ctx.app, s, `/api/v1/agencies/${agencyId('AG-06')}`);
      expect(res.statusCode).toBe(404);
      expect(codes((await get(ctx.app, s, '/api/v1/agencies')).json().items)).not.toContain(
        'AG-06',
      );
    } finally {
      await ctx.prisma.userAgencyScope.update({ where: { id: scope.id }, data: { validTo: null } });
    }
  });
});

describe('Utilisateurs', () => {
  it('refuse la liste des utilisateurs à un agent terrain (403)', async () => {
    const s = await login(ctx.app, 'AGT-001');
    const res = await get(ctx.app, s, '/api/v1/users');
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('FORBIDDEN');
  });

  it('un superviseur ne liste que les utilisateurs de son agence', async () => {
    const s = await login(ctx.app, 'SUP-01');
    const res = await get(ctx.app, s, '/api/v1/users?pageSize=100');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBeGreaterThan(0);
    expect(new Set(body.items.map((u: { agencyId: string }) => u.agencyId))).toEqual(
      new Set([agencyId('AG-01')]),
    );
  });

  it("un superviseur ne peut pas lire un utilisateur d'une autre agence par son identifiant (404)", async () => {
    const other = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'SUP-02' } });
    const s = await login(ctx.app, 'SUP-01');
    expect((await get(ctx.app, s, `/api/v1/users/${other.id}`)).statusCode).toBe(404);
  });

  it('un filtre explicite sur une autre agence ne contourne pas le périmètre', async () => {
    const s = await login(ctx.app, 'SUP-01');
    const res = await get(ctx.app, s, `/api/v1/users?agencyId=${agencyId('AG-02')}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ items: [], total: 0 });
  });

  it("n'expose jamais le hash du mot de passe", async () => {
    const s = await login(ctx.app, 'CHF-01');
    const res = await get(ctx.app, s, '/api/v1/users?pageSize=100');
    expect(res.body).not.toMatch(/passwordHash|argon2/);
  });

  it('rejette un identifiant mal formé (400)', async () => {
    const s = await login(ctx.app, 'SUP-01');
    expect((await get(ctx.app, s, '/api/v1/users/pas-un-uuid')).statusCode).toBe(400);
  });
});
