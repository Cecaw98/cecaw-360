// T04 — Saisie hors ligne puis synchronisation, sans doublon (§4.13, règle 9).
// Scénario 1 — Un agent enregistre un prospect et son lieu (position GPS ponctuelle).
import { type APIRequestContext, devices, expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = process.env.CECAW_TEST_API_URL ?? 'http://localhost:4000/api/v1';
const MOBILE = process.env.CECAW_TEST_MOBILE_URL ?? 'http://localhost:3001';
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

function phoneContext(browser: import('@playwright/test').Browser) {
  return browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
    permissions: ['geolocation'],
    geolocation: GEO,
  });
}

async function loginPhone(page: import('@playwright/test').Page, code: string) {
  await page.goto(`${MOBILE}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/today$/);
}

test('T04 : visite et rapport saisis hors connexion, transmis au retour du réseau sans doublon', async ({
  browser,
}) => {
  // --- Préparation par l'API : SUP-01 affecte une visite de recouvrement à AGT-001.
  const sup = await apiSession('SUP-01');
  const types = await json<{ items: { id: string; code: string }[] }>(sup.ctx, '/mission-types');
  const agents = await json<{ items: { id: string; employeeCode: string; agencyId: string }[] }>(
    sup.ctx,
    '/users?role=AGENT_TERRAIN&pageSize=100',
  );
  const agent = agents.items.find((a) => a.employeeCode === 'AGT-001')!;
  const clients = await json<{ items: { id: string }[] }>(sup.ctx, '/clients?pageSize=1');
  const now = Date.now();
  const created = await sup.ctx.post(`${API}/missions`, {
    headers: { 'x-csrf-token': sup.csrf, 'idempotency-key': crypto.randomUUID() },
    data: {
      missionTypeId: types.items.find((t) => t.code === 'RECOVERY_VISIT')!.id,
      title: `T04 hors connexion ${now}`,
      agencyId: agent.agencyId,
      targetType: 'CLIENT',
      targetId: clients.items[0]!.id,
      assignedToId: agent.id,
      scheduledStartAt: new Date(now - 30 * 60_000).toISOString(),
      scheduledEndAt: new Date(now + 60 * 60_000).toISOString(),
    },
  });
  expect(created.status()).toBe(201);
  const missionId = (await created.json()).id as string;

  // --- Téléphone : la fiche est consultée en ligne (mise en cache), puis le réseau est coupé.
  const phone = await phoneContext(browser);
  const page = await phone.newPage();
  page.on('dialog', (d) => void d.accept());
  await loginPhone(page, 'AGT-001');
  await page.goto(`${MOBILE}/missions/${missionId}`);
  await expect(page.getByRole('button', { name: 'Démarrer la visite' })).toBeVisible();

  await phone.setOffline(true);
  await expect(page.getByText('Hors connexion').first()).toBeVisible();

  await page.getByRole('button', { name: 'Démarrer la visite' }).click();
  const ops = page.getByRole('list', { name: 'Opérations de la visite' });
  await expect(ops.getByText('En attente d’envoi').first()).toBeVisible();
  await expect(ops.getByText('Synchronisé')).toHaveCount(0);

  await page.getByLabel(/Résultat de la visite/).selectOption('DONE');
  await page.getByLabel(/Personne rencontrée/).selectOption('CLIENT');
  await page
    .getByLabel(/Observations/)
    .fill('Débiteur rencontré à son étal ; saisie hors connexion.');
  await page
    .getByRole('radiogroup', { name: /Tentative de contact/ })
    .getByRole('radio', { name: 'Oui' })
    .click();
  await page
    .getByRole('radiogroup', { name: /Contact effectif/ })
    .getByRole('radio', { name: 'Oui' })
    .click();
  await page.getByLabel(/Prochaine action de recouvrement/).selectOption('REVISIT');
  await page.getByRole('button', { name: /Terminer la visite/ }).click();
  await page.getByRole('button', { name: 'Soumettre le rapport' }).click();

  // Jamais « transmis » tant que le serveur n'a pas confirmé.
  await expect(
    page.getByText(/Rapport enregistré sur le téléphone, en attente d’envoi/),
  ).toBeVisible();
  await expect(page.getByText(/Rapport transmis/)).toHaveCount(0);
  const before = await json<{ total: number }>(sup.ctx, `/reports?missionId=${missionId}`);
  expect(before.total).toBe(0);

  // --- Retour du réseau : synchronisation automatique, confirmation du serveur.
  await phone.setOffline(false);
  await expect(page.getByText(/Rapport transmis et figé/)).toBeVisible({ timeout: 30_000 });
  await expect(ops.getByText('En attente d’envoi')).toHaveCount(0);

  // --- Côté serveur : exactement un rapport soumis, une visite, trois horodatages distincts.
  const after = await json<{
    total: number;
    items: { id: string; status: string; offline: boolean }[];
  }>(sup.ctx, `/reports?missionId=${missionId}`);
  expect(after.total).toBe(1);
  expect(after.items[0]).toMatchObject({ status: 'SUBMITTED', offline: true });
  const report = await json<{
    coherence: { status: string };
    timestamps: { recordedAtDevice: string; receivedAtServer: string; syncedAtServer: string };
    hashVerified: boolean;
  }>(sup.ctx, `/reports/${after.items[0]!.id}`);
  expect(report.hashVerified).toBe(true);
  expect(new Date(report.timestamps.receivedAtServer).getTime()).toBeGreaterThan(
    new Date(report.timestamps.recordedAtDevice).getTime(),
  );
  const mission = await json<{ status: string; statusHistory: { action: string }[] }>(
    sup.ctx,
    `/missions/${missionId}`,
  );
  expect(mission.status).toBe('CLOSED');
  expect(mission.statusHistory.filter((h) => h.action === 'start')).toHaveLength(1);

  await phone.close();
  await sup.ctx.dispose();
});

test('Scénario 1 : un agent enregistre un prospect et son lieu avec sa position', async ({
  browser,
}) => {
  const phone = await phoneContext(browser);
  const page = await phone.newPage();
  await loginPhone(page, 'AGT-001');
  await page.getByRole('link', { name: 'Prospect +' }).click();
  const name = `Prospect E2E ${Date.now()}`;
  await page.getByLabel('Nom *', { exact: true }).fill('Ebogo');
  await page.getByLabel('Prénom *', { exact: true }).fill('Clarisse');
  await page.getByLabel('Nom commercial').fill(name);
  await page.getByRole('textbox', { name: 'Activité', exact: true }).fill('Vente de tissus');
  await page
    .getByRole('group', { name: 'Lieu d’activité', exact: true })
    .getByLabel('Adresse ou repère *')
    .fill('Marché Sandaga, allée 4');
  await page
    .getByRole('group', { name: 'Lieu d’activité', exact: true })
    .getByRole('button', { name: 'Enregistrer ma position actuelle' })
    .click();
  await expect(page.getByText(/Position captée \(précision 12 m\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer le prospect' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(page.getByText('Toutes vos opérations sont confirmées par le serveur.')).toBeVisible(
    { timeout: 20_000 },
  );

  const sup = await apiSession('SUP-01');
  const found = await json<{ items: { id: string; reference: string }[] }>(
    sup.ctx,
    `/prospects?q=${encodeURIComponent(name)}`,
  );
  expect(found.items).toHaveLength(1);
  const locations = await json<{ items: { verificationStatus: string; latitude: number }[] }>(
    sup.ctx,
    `/locations?ownerId=${found.items[0]!.id}`,
  );
  expect(locations.items[0]).toMatchObject({
    verificationStatus: 'VISITED',
    latitude: GEO.latitude,
  });
  await phone.close();
  await sup.ctx.dispose();
});
