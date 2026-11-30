// T07 — Création et suivi d'une action (§4.20, F-016, F-017, D-025).
// L'action naît du rapport de recouvrement ; l'agent la réalise HORS CONNEXION sur la PWA ;
// l'encadrement la vérifie sur le web. Rien n'est « transmis » avant confirmation du serveur.
import { type APIRequestContext, devices, expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';
const WEB = 'http://localhost:3000';
const MOBILE = 'http://localhost:3001';
const GEO = { latitude: 4.0483, longitude: 9.7043, accuracy: 12 };

async function apiSession(code: string) {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/auth/login`, { data: { identifier: code, password } });
  expect(res.ok()).toBe(true);
  return { ctx, csrf: (await res.json()).csrfToken as string };
}

async function json<T>(ctx: APIRequestContext, path: string): Promise<T> {
  const res = await ctx.get(`${API}${path}`);
  expect(res.ok(), path).toBe(true);
  return res.json() as Promise<T>;
}

async function send(s: { ctx: APIRequestContext; csrf: string }, path: string, data: unknown) {
  const res = await s.ctx.post(`${API}${path}`, {
    headers: { 'x-csrf-token': s.csrf, 'idempotency-key': crypto.randomUUID() },
    data,
  });
  expect(res.ok(), `${path} : ${await res.text()}`).toBe(true);
  return res.json();
}

test('T07 : action issue du rapport, réalisée hors connexion, vérifiée par l’encadrement', async ({
  browser,
}) => {
  // --- Préparation : rapport de recouvrement prévoyant une relance téléphonique.
  const sup = await apiSession('SUP-01');
  const agt = await apiSession('AGT-001');
  const types = await json<{ items: { id: string; code: string }[] }>(sup.ctx, '/mission-types');
  const agents = await json<{ items: { id: string; employeeCode: string; agencyId: string }[] }>(
    sup.ctx,
    '/users?role=AGENT_TERRAIN&pageSize=100',
  );
  const agent = agents.items.find((a) => a.employeeCode === 'AGT-001')!;
  const clients = await json<{ items: { id: string }[] }>(sup.ctx, '/clients?pageSize=1');
  const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
  const mission = await send(sup, '/missions', {
    missionTypeId: types.items.find((t) => t.code === 'RECOVERY_VISIT')!.id,
    title: `T07 actions ${Date.now()}`,
    agencyId: agent.agencyId,
    targetType: 'CLIENT',
    targetId: clients.items[0]!.id,
    assignedToId: agent.id,
    scheduledStartAt: at(-120),
    scheduledEndAt: at(-60),
  });
  const gps = { latitude: GEO.latitude, longitude: GEO.longitude, accuracyMeters: 10 };
  const visit = await send(agt, `/missions/${mission.id}/start`, {
    startedAtDevice: at(-50),
    gps: { ...gps, capturedAtDevice: at(-50) },
  });
  const report = await send(agt, '/reports', {
    missionId: mission.id,
    startedAtDevice: at(-49),
    payload: {},
  });
  await send(agt, `/visits/${visit.id}/check-out`, {
    endedAtDevice: at(-30),
    gps: { ...gps, capturedAtDevice: at(-30) },
  });
  const description = `T07 : rappeler le débiteur ${Date.now()}`;
  await send(agt, `/reports/${report.id}/submit`, {
    payload: {
      visitOutcome: 'DONE',
      personMet: 'CLIENT',
      observations: 'Débiteur rencontré, demande un rappel.',
      contactAttempted: true,
      contactEffective: true,
      promiseMade: false,
      nextRecoveryAction: 'CALL',
      nextActions: description,
    },
    recordedAtDevice: at(-29),
  });
  const created = await json<{ items: { id: string; status: string }[] }>(
    sup.ctx,
    `/actions?missionId=${mission.id}`,
  );
  expect(created.items).toHaveLength(1);
  const actionId = created.items[0]!.id;

  // --- PWA : l'agent consulte ses actions en ligne (mise en cache), puis coupe le réseau.
  const phone = await browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
    permissions: ['geolocation'],
    geolocation: GEO,
  });
  const page = await phone.newPage();
  await page.goto(`${MOBILE}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill('AGT-001');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole('link', { name: 'Actions', exact: true }).click();
  await page.getByText(description).click();
  await expect(page.getByRole('heading', { name: 'Relance téléphonique' })).toBeVisible();

  await phone.setOffline(true);
  await page.getByLabel('Compte rendu de réalisation').fill('Débiteur rappelé, passage prévu.');
  await page.getByRole('button', { name: 'Déclarer l’action réalisée' }).click();
  await expect(page.getByText(/Réalisation enregistrée sur le téléphone/)).toBeVisible();
  await expect(page.getByText(/Réalisation transmise/)).toHaveCount(0);
  const before = await json<{ storedStatus: string }>(sup.ctx, `/actions/${actionId}`);
  expect(before.storedStatus).toBe('OPEN');

  await phone.setOffline(false);
  await expect(page.getByText(/Réalisation transmise/)).toBeVisible({ timeout: 30_000 });
  const after = await json<{ status: string; completedOnTime: boolean; history: unknown[] }>(
    sup.ctx,
    `/actions/${actionId}`,
  );
  expect(after.status).toBe('COMPLETED');
  expect(after.completedOnTime).toBe(true);

  // --- Web : le superviseur vérifie la réalisation.
  const desk = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Douala' });
  const web = await desk.newPage();
  await web.goto(`${WEB}/login`);
  await web.getByLabel('Matricule ou adresse e-mail').fill('SUP-01');
  await web.getByLabel('Mot de passe').fill(password);
  await web.getByRole('button', { name: 'Se connecter' }).click();
  await expect(web).toHaveURL(/\/dashboard$/);
  await expect(web.getByRole('list', { name: 'Alertes' })).toBeVisible();
  await web.goto(`${WEB}/actions/${actionId}`);
  await expect(web.getByText('Débiteur rappelé, passage prévu.').first()).toBeVisible();
  await web.getByRole('button', { name: 'Vérifier' }).click();
  await web.getByRole('button', { name: 'Confirmer la vérification' }).click();
  await expect(web.getByText('Vérifiée', { exact: true })).toBeVisible();

  await phone.close();
  await desk.close();
  await sup.ctx.dispose();
  await agt.ctx.dispose();
});
