// Vérifications de sécurité réalisables (§7 étape 5, point 15) : en-têtes HTTP de l'API, attributs
// des cookies de session, CORS limité aux deux applications, aucune trace de la pile technique.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD, cookiesOf, setupTestApp, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setupTestApp();
});
afterAll(async () => teardown(ctx));

describe('en-têtes et cookies', () => {
  it('en-têtes de protection, sans divulgation de la pile technique', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('cookies de session : httpOnly, SameSite=Strict, chemin restreint pour le renouvellement', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'AGT-001', password: DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const cookies = [...cookiesOf(res).entries()];
    expect(cookies.length).toBeGreaterThanOrEqual(2);
    for (const [name, c] of cookies) {
      expect(c.raw, name).toMatch(/; HttpOnly/i);
      expect(c.raw, name).toMatch(/; SameSite=Strict/i);
    }
    // Le jeton de renouvellement n'est envoyé qu'à la route de renouvellement.
    const paths = cookies.map(([, c]) => /; Path=([^;]+)/i.exec(c.raw)?.[1]);
    expect(paths).toContain('/');
    expect(paths.some((x) => x && x !== '/' && x.includes('auth'))).toBe(true);
    // Le corps ne contient la valeur d'aucun jeton de session (seulement le jeton CSRF).
    for (const [name, c] of cookies) expect(res.body, name).not.toContain(c.value);
  });

  it('CORS : une origine inconnue n’est pas autorisée', async () => {
    const res = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: { origin: 'https://exemple.invalid', 'access-control-request-method': 'POST' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('erreur interne ou route inconnue : message générique, sans pile ni requête SQL', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/inexistant' });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toMatch(/at \w+ \(|prisma|SELECT /i);
    expect(res.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});
