// Scénario officiel du 17 décembre 2026 (§6.9, docs/demo/SCENARIO_17_DECEMBRE.md), joué de bout
// en bout, dans l'ordre de la présentation, sur une base fraîchement ensemencée (projet « demo »,
// exécuté avant les autres). Une capture par étape clé est enregistrée dans demo/screenshots/
// (support de présentation et plan de repli).
import { resolve } from 'node:path';
import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  devices,
  expect,
  request,
  test,
} from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';
const WEB = 'http://localhost:3000';
const MOBILE = 'http://localhost:3001';
/** Position fictive (Douala, marché de Sandaga), précision 12 m. */
const GEO = { latitude: 4.0483, longitude: 9.7043, accuracy: 12 };
const SHOTS = resolve(import.meta.dirname, 'screenshots');

test.describe.configure({ mode: 'serial' });

/** État partagé entre les étapes, comme pendant la démonstration. */
const demo = {
  stamp: Date.now().toString(36).toUpperCase(),
  prospectName: '',
  missionId: '',
  missionTitle: '',
  reportId: '',
  coverageBefore: null as null | Record<string, unknown>,
};

const shot = (page: Page, name: string) =>
  page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage: false });

function desk(browser: Browser) {
  return browser.newContext({
    ...devices['Desktop Chrome'],
    viewport: { width: 1366, height: 860 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
  });
}

function phone(browser: Browser) {
  return browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
    permissions: ['geolocation'],
    geolocation: GEO,
  });
}

async function loginWeb(ctx: BrowserContext, code: string) {
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

async function loginPhone(ctx: BrowserContext, code: string) {
  const page = await ctx.newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${MOBILE}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/today$/);
  return page;
}

async function api(code: string) {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/auth/login`, { data: { identifier: code, password } });
  expect(res.ok()).toBe(true);
  return ctx;
}

async function json<T>(ctx: APIRequestContext, path: string): Promise<T> {
  const res = await ctx.get(`${API}${path}`);
  expect(res.ok(), path).toBe(true);
  return res.json() as Promise<T>;
}

async function yes(page: Page, group: RegExp, answer: 'Oui' | 'Non' = 'Oui') {
  await page.getByRole('radiogroup', { name: group }).getByRole('radio', { name: answer }).click();
}

/** Heure de Douala (UTC+1) « HH:MM », décalée de `minutes`, bornée à la journée. */
function doualaTime(minutes: number) {
  const d = new Date(Date.now() + 3_600_000 + minutes * 60_000);
  const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
  const day = d.toISOString().slice(0, 10);
  if (day < today) return '00:00';
  if (day > today) return '23:59';
  return d.toISOString().slice(11, 16);
}
const todayDouala = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
const inDays = (n: number) =>
  new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------------

test('Scénario 1 — l’agent enregistre un prospect et son lieu (position ponctuelle)', async ({
  browser,
}) => {
  const ctx = await phone(browser);
  const page = await loginPhone(ctx, 'AGT-001');
  await shot(page, '01-agent-aujourdhui');
  await page.getByRole('link', { name: 'Prospect +' }).click();
  demo.prospectName = `Boutique Ebogo ${demo.stamp}`;
  await page.getByLabel('Nom *', { exact: true }).fill('Ebogo');
  await page.getByLabel('Prénom *', { exact: true }).fill('Clarisse');
  await page.getByLabel('Nom commercial').fill(demo.prospectName);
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
  await shot(page, '02-prospect-position');
  await page.getByRole('button', { name: 'Enregistrer le prospect' }).click();
  await expect(page.getByText('Toutes vos opérations sont confirmées par le serveur.')).toBeVisible(
    { timeout: 20_000 },
  );
  await ctx.close();
});

test('Scénario 2 — le chef d’agence planifie, l’agent réalise la visite sur la PWA', async ({
  browser,
}) => {
  // Web : CHF-01 planifie une visite de prospection chez le prospect du scénario 1.
  const office = await desk(browser);
  const web = await loginWeb(office, 'CHF-01');
  await web.goto(`${WEB}/missions/new`);
  await web.getByLabel('Type de mission').selectOption({ label: 'Visite de prospection' });
  await web.getByLabel('Rechercher une cible').fill(demo.prospectName);
  await web
    .getByRole('radiogroup', { name: 'Cibles' })
    .getByRole('radio')
    .first()
    .check({ timeout: 15_000 });
  await web.getByLabel('Date').fill(todayDouala());
  await web.getByLabel('Début (Douala)').fill(doualaTime(-15));
  await web.getByLabel('Fin (Douala)').fill(doualaTime(90));
  const agent = await web
    .locator('#assignedToId option', { hasText: 'AGT-001' })
    .getAttribute('value');
  await web.getByLabel('Agent affecté').selectOption(agent!);
  demo.missionTitle = `Prospection ${demo.prospectName}`;
  await web.getByLabel('Objet').fill(demo.missionTitle);
  await shot(web, '03-chef-planification');
  await web.getByRole('button', { name: 'Créer la mission' }).click();
  await expect(web).toHaveURL(/\/missions\/[0-9a-f-]{36}$/);
  demo.missionId = web.url().split('/').pop()!;
  await expect(web.getByText('Affectée').first()).toBeVisible();

  // PWA : AGT-001 retrouve la mission du jour, l'accepte, la réalise et soumet le rapport.
  const field = await phone(browser);
  const page = await loginPhone(field, 'AGT-001');
  const card = page
    .getByRole('list', { name: 'Missions du jour' })
    .locator(`a[href="/missions/${demo.missionId}"]`);
  await expect(card).toBeVisible();
  await card.click();
  await page.getByRole('button', { name: 'Accepter la mission' }).click();
  await page.getByRole('button', { name: 'Démarrer la visite' }).click();
  await page.getByLabel(/Résultat de la visite/).selectOption('DONE');
  await page.getByLabel(/Personne rencontrée/).selectOption('CLIENT');
  await page
    .getByLabel(/Observations/)
    .fill('Commerce de tissus actif, stock important ; la gérante souhaite financer un stock.');
  await page.getByLabel(/Activité exercée/).fill('Vente de tissus');
  await page.getByLabel(/Besoin exprimé/).selectOption('WORKING_CAPITAL');
  await page.getByLabel(/Niveau d’intérêt/).selectOption('HOT');
  await page.getByLabel(/Prochaine étape/).selectOption('BRANCH_APPOINTMENT');
  await shot(page, '04-agent-rapport');
  await page.getByRole('button', { name: /Terminer la visite/ }).click();
  await page.getByRole('button', { name: 'Soumettre le rapport' }).click();
  await expect(page.getByText(/Rapport transmis et figé/)).toBeVisible({ timeout: 30_000 });
  await shot(page, '05-agent-rapport-transmis');

  // Contrôle négatif : un agent d'une autre agence n'ouvre pas la mission par son adresse.
  const intruderCtx = await phone(browser);
  const intruder = await loginPhone(intruderCtx, 'AGT-004');
  await intruder.goto(`${MOBILE}/missions/${demo.missionId}`);
  await expect(intruder.getByRole('alert')).toHaveText(
    'Mission introuvable ou hors de votre périmètre.',
  );

  await Promise.all([office.close(), field.close(), intruderCtx.close()]);
});

test('Scénario 3 — le superviseur contre-vérifie : une divergence apparaît, le rapport initial est intact', async ({
  browser,
}) => {
  const sup = await api('SUP-01');
  const reports = await json<{ items: { id: string }[] }>(
    sup,
    `/reports?missionId=${demo.missionId}`,
  );
  expect(reports.items).toHaveLength(1);
  demo.reportId = reports.items[0]!.id;
  const original = await json<{ immutableHash: string }>(sup, `/reports/${demo.reportId}`);

  const office = await desk(browser);
  const web = await loginWeb(office, 'SUP-01');
  await web.goto(`${WEB}/reports/${demo.reportId}`);
  await expect(web.getByText('Empreinte vérifiée').first()).toBeVisible();
  await shot(web, '06-superviseur-rapport-fige');
  await web.getByRole('button', { name: 'Contre-vérifier' }).click();
  const verifier = web.getByLabel('Contrôleur');
  await expect(verifier.locator('option', { hasText: 'AGT-001' })).toHaveCount(0);
  await verifier.selectOption(
    (await verifier.locator('option', { hasText: 'SUP-01' }).getAttribute('value'))!,
  );
  await web.getByRole('button', { name: 'Créer la contre-visite' }).click();
  await expect(web).toHaveURL(/\/verifications\/[0-9a-f-]{36}$/);
  const verificationId = web.url().split('/').pop()!;
  const cv = await json<{ verificationMission: { id: string } }>(
    sup,
    `/verifications/${verificationId}`,
  );

  // PWA : le superviseur constate sur place, sans voir le constat de l'agent.
  const field = await phone(browser);
  const page = await loginPhone(field, 'SUP-01');
  await page.goto(`${MOBILE}/missions/${cv.verificationMission.id}`);
  await expect(page.getByText('Contre-vérification indépendante')).toBeVisible();
  await page.getByRole('button', { name: 'Démarrer la visite' }).click();
  await page.getByLabel(/Résultat de la visite/).selectOption('DONE');
  await page.getByLabel(/Personne rencontrée/).selectOption('CLIENT');
  await page
    .getByLabel(/Observations/)
    .fill('Commerce ouvert ; la gérante dit n’avoir aucun projet de crédit à court terme.');
  await page.getByLabel(/Le lieu visité correspond/).selectOption('YES');
  await page.getByLabel(/Conclusion du contrôleur/).selectOption('PARTIALLY_CONFIRMED');
  await page.getByLabel(/Niveau d’intérêt/).selectOption('COLD');
  await page.getByRole('button', { name: /Terminer la visite/ }).click();
  await page.getByRole('button', { name: 'Soumettre le rapport' }).click();
  await expect(page.getByText(/Rapport transmis et figé/)).toBeVisible({ timeout: 30_000 });

  // Web : la comparaison montre l'écart ; le rapport initial n'a pas changé.
  await web.reload();
  await expect(web.getByText('Divergente').first()).toBeVisible();
  await expect(web.getByText('Inchangé (empreinte vérifiée)')).toBeVisible();
  const row = web.getByRole('row', { name: /Niveau d’intérêt/ });
  await expect(row.getByText('Divergent')).toBeVisible();
  await shot(web, '07-superviseur-comparaison');
  const after = await json<{ immutableHash: string; hashVerified: boolean }>(
    sup,
    `/reports/${demo.reportId}`,
  );
  expect(after).toMatchObject({ immutableHash: original.immutableHash, hashVerified: true });

  await Promise.all([office.close(), field.close(), sup.dispose()]);
});

test('Scénario 4 — visite de recouvrement avec promesse : jamais un paiement, aucun double comptage', async ({
  browser,
}) => {
  const dg = await api('DG-01');
  const coverage = () =>
    json<Record<string, unknown>>(dg, '/recovery/coverage').then((c) => ({
      population: c.population,
      coverageRate: (c.coverageRate as { value: number }).value,
      contactRate: (c.contactRate as { value: number }).value,
      withoutAction: c.withoutAction,
    }));
  demo.coverageBefore = await coverage();

  // Mission préparée par le seed (D-023) : visite du jour chez un débiteur déjà contacté.
  const rec = await api('REC-01');
  const planned = await json<{ items: { id: string }[] }>(
    rec,
    `/missions?q=${encodeURIComponent('débiteur déjà contacté')}&status=ASSIGNED&sort=scheduledStartAt:asc`,
  );
  expect(planned.items.length).toBeGreaterThan(0);
  const missionId = planned.items[0]!.id;

  const field = await phone(browser);
  const page = await loginPhone(field, 'REC-01');
  const card = page
    .getByRole('list', { name: 'Missions du jour' })
    .locator(`a[href="/missions/${missionId}"]`);
  await expect(card).toBeVisible();
  await shot(page, '08-recouvrement-aujourdhui');
  await card.click();
  await page.getByRole('button', { name: 'Démarrer la visite' }).click();
  await page.getByLabel(/Résultat de la visite/).selectOption('DONE');
  await page.getByLabel(/Personne rencontrée/).selectOption('CLIENT');
  await page
    .getByLabel(/Observations/)
    .fill('Débiteur rencontré à sa boutique ; activité en reprise après la saison des pluies.');
  await yes(page, /Tentative de contact/);
  await yes(page, /Contact effectif/);
  await yes(page, /Promesse de paiement recueillie/);
  await page.getByLabel(/Montant promis/).fill('25000');
  await page.getByLabel(/Date promise/).fill(inDays(7));
  await page.getByLabel(/Prochaine action de recouvrement/).selectOption('CALL');
  await page
    .getByLabel(/Actions à poursuivre/)
    .fill('Rappeler le débiteur la veille de l’échéance.');
  await shot(page, '09-recouvrement-promesse');
  await page.getByRole('button', { name: /Terminer la visite/ }).click();
  await page.getByRole('button', { name: 'Soumettre le rapport' }).click();
  await expect(page.getByText(/Rapport transmis et figé/)).toBeVisible({ timeout: 30_000 });

  // La promesse est enregistrée, jamais « honorée » ; une action de suivi est créée.
  const promises = await json<{ items: { reference: string; status: string }[] }>(
    rec,
    `/recovery/promises?missionId=${missionId}`,
  );
  expect(promises.items).toHaveLength(1);
  expect(promises.items[0]!.status).toBe('RECORDED');
  const actions = await json<{ items: { id: string; description: string }[] }>(
    rec,
    `/actions?missionId=${missionId}`,
  );
  expect(actions.items.length).toBeGreaterThan(0);

  // Débiteur déjà couvert : couverture, contact et « sans action » inchangés.
  expect(await coverage()).toEqual(demo.coverageBefore);

  // Web : la promesse « Enregistrée » et l'action à suivre sont visibles.
  const office = await desk(browser);
  const web = await loginWeb(office, 'REC-01');
  await web.goto(`${WEB}/recovery`);
  await web.getByRole('tab', { name: 'Promesses de paiement' }).click();
  await web.getByLabel('Statut de la promesse').selectOption('RECORDED');
  await expect(
    web.getByRole('row').filter({ hasText: promises.items[0]!.reference }),
  ).toContainText('Enregistrée');
  await shot(web, '10-recouvrement-promesse-enregistree');
  // Action issue du rapport : ouverte depuis la liste des actions à suivre de l'agent.
  await web.goto(`${WEB}/actions/${actions.items[0]!.id}`);
  await expect(web.getByText(actions.items[0]!.description).first()).toBeVisible();
  await shot(web, '11-actions-a-suivre');

  await Promise.all([field.close(), office.close(), dg.dispose(), rec.dispose()]);
});

test('Conclusion — la Direction consulte les indicateurs consolidés et les missions à reprendre', async ({
  browser,
}) => {
  const office = await desk(browser);
  const web = await loginWeb(office, 'DG-01');
  await expect(web.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  await expect(web.getByLabel('Chiffres clés')).toBeVisible();
  await shot(web, '12-direction-tableau-de-bord');

  // Jeu pédagogique (D-006) : chiffres recalculés depuis la base, jamais codés en dur.
  await web.goto(`${WEB}/dashboard/recovery`);
  await expect(web.getByLabel(/^K06 — /)).toContainText('62,5 %');
  await expect(web.getByLabel(/^K07 — /)).toContainText('40 %');
  await expect(web.getByLabel(/^K08 — /)).toContainText('45');
  await shot(web, '13-direction-recouvrement');

  // Missions nécessitant une intervention : la tuile ouvre une liste non vide.
  await web.goto(`${WEB}/dashboard`);
  await web
    .getByLabel('Chiffres clés')
    .getByRole('link', { name: /Missions en retard/ })
    .click();
  await expect(web).toHaveURL(/\/missions\?late=true/);
  await expect(web.locator('tbody tr').first()).toBeVisible();
  await shot(web, '14-direction-missions-en-retard');
  await office.close();
});
