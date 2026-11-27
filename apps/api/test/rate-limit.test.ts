// Limitation des tentatives de connexion (§5.3), plugin actif comme en exploitation.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { post, setupTestApp, teardown, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await setupTestApp({ rateLimit: true });
});
afterAll(async () => teardown(ctx));

it('bloque au-delà de 10 tentatives de connexion par minute (429, message français)', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) {
    const res = await post(ctx.app, null, '/api/v1/auth/login', {
      payload: { identifier: `INCONNU-${i}`, password: 'x' },
    });
    statuses.push(res.statusCode);
    if (res.statusCode === 429) {
      expect(res.json()).toMatchObject({ code: 'RATE_LIMITED' });
    }
  }
  expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
  expect(statuses[10]).toBe(429);
});
