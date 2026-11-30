// T06 — Contre-vérification indépendante (§4.19, F-014, F-015, D-022, D-024).
// Scénario 3 — Le superviseur consulte le rapport, réalise une contre-vérification indépendante
// sur la PWA ; une divergence apparaît, sans que le rapport initial soit modifié.
import { type APIRequestContext, devices, expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';
const WEB = 'http://localhost:3000';
const MOBILE = 'http://localhost:3001';
const GEO = { latitude: 4.0483, longitude: 9.7043, accuracy: 12 };
const ORIGINAL_OBSERVATIONS = 'T06 : débiteur rencontré à son étal, contact établi.';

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

async function send(
  s: { ctx: APIRequestContext; csrf: string },
  path: string,
  data: unknown,
  method: 'post' | 'patch' = 'post',
) {
  const res = await s.ctx[method](`${API}${path}`, {
    headers: { 'x-csrf-token': s.csrf, 'idempotency-key': crypto.randomUUID() },
    data,
  });
  expect(res.ok(), `${path} : ${await res.text()}`).toBe(true);
  return res.json();
}

/** Rapport de recouvrement soumis par AGT-001 (préparation par l'API). */
async function originalReport() {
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
    title: `T06 contrôlée ${Date.now()}`,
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
  const submitted = await send(agt, `/reports/${report.id}/submit`, {
    payload: {
      visitOutcome: 'DONE',
      personMet: 'CLIENT',
      observations: ORIGINAL_OBSERVATIONS,
      contactAttempted: true,
      contactEffective: true,
      promiseMade: false,
      nextRecoveryAction: 'REVISIT',
    },
    recordedAtDevice: at(-29),
  });
  await agt.ctx.dispose();
  return { sup, reportId: report.id as string, hash: submitted.immutableHash as string };
}

test('T06 : contre-vérification indépendante sur la PWA, écart visible, rapport initial intact', async ({
  browser,
}) => {
  const { sup, reportId, hash } = await originalReport();

  // --- Web : le superviseur crée la contre-visite depuis le rapport soumis.
  const desk = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Douala' });
  const web = await desk.newPage();
  await web.goto(`${WEB}/login`);
  await web.getByLabel('Matricule ou adresse e-mail').fill('SUP-01');
  await web.getByLabel('Mot de passe').fill(password);
  await web.getByRole('button', { name: 'Se connecter' }).click();
  await expect(web).toHaveURL(/\/dashboard$/);
  await web.goto(`${WEB}/reports/${reportId}`);
  await web.getByRole('button', { name: 'Contre-vérifier' }).click();
  const verifier = web.getByLabel('Contrôleur');
  await expect(verifier.locator('option', { hasText: 'SUP-01' })).toHaveCount(1);
  await expect(verifier.locator('option', { hasText: 'AGT-001' })).toHaveCount(0);
  const supOption = await verifier.locator('option', { hasText: 'SUP-01' }).getAttribute('value');
  await verifier.selectOption(supOption!);
  await web.getByRole('button', { name: 'Créer la contre-visite' }).click();
  await expect(web).toHaveURL(/\/verifications\/[0-9a-f-]{36}$/);
  await expect(web.getByText('Contre-visite à réaliser')).toBeVisible();
  const verificationId = web.url().split('/').pop()!;
  const cv = await json<{ verificationMission: { id: string } }>(
    sup.ctx,
    `/verifications/${verificationId}`,
  );

  // --- PWA : le contrôleur réalise la contre-visite sans voir le constat initial.
  const phone = await browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
    permissions: ['geolocation'],
    geolocation: GEO,
  });
  const page = await phone.newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${MOBILE}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill('SUP-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto(`${MOBILE}/missions/${cv.verificationMission.id}`);
  await expect(page.getByText('Contre-vérification indépendante')).toBeVisible();
  await expect(page.getByText(ORIGINAL_OBSERVATIONS)).toHaveCount(0);

  await page.getByRole('button', { name: 'Démarrer la visite' }).click();
  await page.getByLabel(/Résultat de la visite/).selectOption('ABSENT');
  await page.getByLabel(/Personne rencontrée/).selectOption('NEIGHBOUR');
  await page.getByLabel(/Observations/).fill('Étal fermé ; un voisin indique une absence.');
  await page.getByLabel(/Le lieu visité correspond/).selectOption('YES');
  await page.getByLabel(/Conclusion du contrôleur/).selectOption('NOT_CONFIRMED');
  await page
    .getByRole('radiogroup', { name: /Tentative de contact/ })
    .getByRole('radio', { name: 'Oui' })
    .click();
  await page
    .getByRole('radiogroup', { name: /Contact effectif/ })
    .getByRole('radio', { name: 'Non' })
    .click();
  await page.getByRole('button', { name: /Terminer la visite/ }).click();
  await page.getByRole('button', { name: 'Soumettre le rapport' }).click();
  await expect(page.getByText(/Rapport transmis et figé/)).toBeVisible({ timeout: 30_000 });

  // --- Web : la comparaison montre la divergence ; la gravité est fixée par l'encadrement.
  await web.reload();
  await expect(web.getByText('Divergente').first()).toBeVisible();
  await expect(web.getByText('Inchangé (empreinte vérifiée)')).toBeVisible();
  const row = web.getByRole('row', { name: /Contact effectif avec le débiteur/ });
  await expect(row.getByText('Divergent')).toBeVisible();
  await row.getByRole('button', { name: 'Qualifier' }).click();
  await web.getByLabel('Gravité').selectOption('HIGH');
  await web.getByLabel('Commentaire').fill('Contact déclaré non confirmé sur place.');
  await web.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row.getByText('Élevée')).toBeVisible();

  // --- Rapport initial : même empreinte, contenu inchangé, revue « contre-vérifié ».
  const original = await json<{
    immutableHash: string;
    hashVerified: boolean;
    payload: { observations: string };
    review: { status: string };
  }>(sup.ctx, `/reports/${reportId}`);
  expect(original.immutableHash).toBe(hash);
  expect(original.hashVerified).toBe(true);
  expect(original.payload.observations).toBe(ORIGINAL_OBSERVATIONS);
  expect(original.review.status).toBe('COUNTER_VERIFIED');

  await phone.close();
  await desk.close();
  await sup.ctx.dispose();
});
