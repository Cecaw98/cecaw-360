import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/modules/audit/audit.service.js';
import {
  cookiesOf,
  get,
  login,
  post,
  setupTestApp,
  teardown,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await setupTestApp();
});
afterAll(async () => teardown(ctx));

describe('Santé et documentation', () => {
  it('GET /health répond sans authentification', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', appMode: 'DEMO', database: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('expose la documentation OpenAPI des routes', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    const paths = Object.keys(res.json().paths);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/auth/login',
        '/api/v1/auth/me',
        '/api/v1/agencies',
        '/api/v1/users',
      ]),
    );
  });
});

describe('Connexion', () => {
  it('ouvre une session par cookies httpOnly, sans jeton dans le corps', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'agt-001', password: process.env.DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const cookies = cookiesOf(res);
    for (const name of ['cecaw_at', 'cecaw_rt']) {
      const c = cookies.get(name);
      expect(c, name).toBeDefined();
      expect(c!.raw).toMatch(/HttpOnly/i);
      expect(c!.raw).toMatch(/SameSite=Strict/i);
    }
    expect(cookies.get('cecaw_rt')!.raw).toMatch(/Path=\/api\/v1\/auth/);
    const body = res.json();
    expect(body.user.roles).toEqual(['AGENT_TERRAIN']);
    expect(body.csrfToken).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain(cookies.get('cecaw_at')!.value);
  });

  it('refuse un mot de passe erroné avec un message générique en français', async () => {
    const res = await post(ctx.app, null, '/api/v1/auth/login', {
      payload: { identifier: 'AGT-002', password: 'mauvais-mot-de-passe' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Identifiant ou mot de passe incorrect.',
    });
    expect(res.json().requestId).toBeTruthy();
  });

  it('répond de la même façon pour un identifiant inconnu', async () => {
    const res = await post(ctx.app, null, '/api/v1/auth/login', {
      payload: { identifier: 'INCONNU-999', password: 'x' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Identifiant ou mot de passe incorrect.');
  });

  it('valide les entrées (400, message français)', async () => {
    const res = await post(ctx.app, null, '/api/v1/auth/login', { payload: { identifier: '' } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Les données envoyées sont invalides.',
    });
  });

  it('verrouille temporairement le compte après 5 échecs, même avec le bon mot de passe ensuite', async () => {
    for (let i = 0; i < 5; i++) {
      await post(ctx.app, null, '/api/v1/auth/login', {
        payload: { identifier: 'AGT-003', password: 'faux' },
      });
    }
    const res = await post(ctx.app, null, '/api/v1/auth/login', {
      payload: { identifier: 'AGT-003', password: process.env.DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toMatch(/verrouillé/);
    await ctx.prisma.user.update({
      where: { employeeCode: 'AGT-003' },
      data: { lockedUntil: null, failedLoginCount: 0 },
    });
  });

  it('journalise les connexions sans mot de passe, dans une chaîne d’audit intègre', async () => {
    const failed = await ctx.prisma.auditEvent.findMany({ where: { action: 'AUTH_LOGIN_FAILED' } });
    expect(failed.length).toBeGreaterThan(0);
    const dump = JSON.stringify(await ctx.prisma.auditEvent.findMany(), (_k, v) =>
      typeof v === 'bigint' ? v.toString() : v,
    );
    expect(dump).not.toContain(process.env.DEMO_PASSWORD!);
    expect(dump).not.toContain('mauvais-mot-de-passe');
    expect(await new AuditService(ctx.prisma).verifyChain()).toBeNull();
  });

  it('détecte un maillon d’audit inséré hors du service (empreinte invalide)', async () => {
    const audit = new AuditService(ctx.prisma);
    const last = await ctx.prisma.auditEvent.findFirstOrThrow({ orderBy: { sequence: 'desc' } });
    const forged = await ctx.prisma.auditEvent.create({
      data: {
        action: 'AUTH_LOGIN_SUCCEEDED',
        entityType: 'User',
        previousEventHash: last.eventHash,
        eventHash: 'f'.repeat(64),
      },
    });
    expect(await audit.verifyChain()).toMatchObject({
      sequence: forged.sequence,
      reason: 'Empreinte invalide',
    });
    await ctx.prisma.$executeRaw`TRUNCATE TABLE "AuditEvent"`;
  });
});

describe('Session', () => {
  it('refuse /auth/me sans cookie (401)', async () => {
    const res = await get(ctx.app, null, '/api/v1/auth/me');
    expect(res.statusCode).toBe(401);
  });

  it('refuse un jeton d’accès falsifié', async () => {
    const s = await login(ctx.app, 'AGT-001');
    const forged = { ...s, cookies: { ...s.cookies, cecaw_at: `${s.cookies.cecaw_at}x` } };
    expect((await get(ctx.app, forged, '/api/v1/auth/me')).statusCode).toBe(401);
  });

  it('renvoie le profil, le périmètre et le jeton CSRF', async () => {
    const s = await login(ctx.app, 'SUP-01');
    const res = await get(ctx.app, s, '/api/v1/auth/me');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user.employeeCode).toBe('SUP-01');
    expect(body.user.agencyScope.map((a: { code: string }) => a.code)).toEqual(['AG-01']);
    expect(body.csrfToken).toBe(s.csrf);
  });

  it('exige le jeton CSRF pour la déconnexion', async () => {
    const s = await login(ctx.app, 'AGT-001');
    const res = await post(ctx.app, s, '/api/v1/auth/logout', { csrf: false });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('CSRF_INVALID');
  });

  it('révoque la session à la déconnexion : le jeton d’accès est immédiatement refusé', async () => {
    const s = await login(ctx.app, 'AGT-001');
    expect((await post(ctx.app, s, '/api/v1/auth/logout')).statusCode).toBe(204);
    expect((await get(ctx.app, s, '/api/v1/auth/me')).statusCode).toBe(401);
    const refresh = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { cecaw_rt: s.cookies.cecaw_rt! },
    });
    expect(refresh.statusCode).toBe(401);
  });

  it('fait tourner le jeton de renouvellement et révoque la famille en cas de réutilisation', async () => {
    const s = await login(ctx.app, 'AGT-002');
    const first = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { cecaw_rt: s.cookies.cecaw_rt! },
    });
    expect(first.statusCode).toBe(200);
    const rotated = Object.fromEntries([...cookiesOf(first)].map(([k, v]) => [k, v.value]));
    expect(rotated.cecaw_rt).not.toBe(s.cookies.cecaw_rt);

    // Rejeu de l'ancien jeton (vol présumé) -> refus et révocation de toute la famille.
    const replay = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { cecaw_rt: s.cookies.cecaw_rt! },
    });
    expect(replay.statusCode).toBe(401);
    const afterReuse = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { cecaw_rt: rotated.cecaw_rt! },
    });
    expect(afterReuse.statusCode).toBe(401);
    expect((await get(ctx.app, { ...s, cookies: rotated }, '/api/v1/auth/me')).statusCode).toBe(
      401,
    );
  });
});
