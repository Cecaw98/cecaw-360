// T01 — Création et affectation de mission (web) puis consultation et acceptation par l'agent (PWA).
// T12 — Un agent d'une autre agence ne peut pas ouvrir la mission par son URL.
import { devices, expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const WEB = 'http://localhost:3000';
const MOBILE = 'http://localhost:3001';

/** Date du jour à Douala (UTC+1) au format AAAA-MM-JJ. */
const todayDouala = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

test('T01 : un superviseur planifie une mission, l’agent la retrouve sur son mobile et l’accepte', async ({
  browser,
}) => {
  // --- Web : SUP-01 planifie une visite de recouvrement pour AGT-001 aujourd'hui.
  const web = await browser.newContext({
    ...devices['Desktop Chrome'],
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
  });
  const page = await web.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill('SUP-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto(`${WEB}/missions/new`);
  await page.getByLabel('Type de mission').selectOption({ label: 'Visite de recouvrement' });
  const firstTarget = page.getByRole('radiogroup', { name: 'Cibles' }).getByRole('radio').first();
  await firstTarget.check();
  await page.getByLabel('Date').fill(todayDouala());
  await page.getByLabel('Début (Douala)').fill('23:00');
  await page.getByLabel('Fin (Douala)').fill('23:50');
  const agentValue = await page
    .locator('#assignedToId option', { hasText: 'AGT-001' })
    .getAttribute('value');
  await page.getByLabel('Agent affecté').selectOption(agentValue!);
  const title = `T01 recouvrement ${Date.now()}`;
  await page.getByLabel('Objet').fill(title);
  await page.getByRole('button', { name: 'Créer la mission' }).click();

  await expect(page).toHaveURL(/\/missions\/[0-9a-f-]{36}$/);
  const missionUrl = page.url();
  const missionId = missionUrl.split('/').pop()!;
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Affectée').first()).toBeVisible();
  const reference = (await page.locator('p.font-mono').first().textContent())!.trim();
  expect(reference).toMatch(/^MIS-\d{4}-\d{6}$/);

  // --- Mobile : AGT-001 voit la mission dans « Aujourd'hui » et l'accepte.
  const mobile = await browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
  });
  const phone = await mobile.newPage();
  await phone.goto(`${MOBILE}/login`);
  await phone.getByLabel('Matricule ou adresse e-mail').fill('AGT-001');
  await phone.getByLabel('Mot de passe').fill(password);
  await phone.getByRole('button', { name: 'Se connecter' }).click();
  await expect(phone).toHaveURL(/\/today$/);
  const card = phone
    .getByRole('list', { name: 'Missions du jour' })
    .locator(`a[href="/missions/${missionId}"]`);
  await expect(card).toBeVisible();
  await expect(card).toContainText('23:00');
  await card.click();
  await expect(phone.getByText(reference)).toBeVisible();
  await phone.getByRole('button', { name: 'Accepter la mission' }).click();
  await expect(phone.getByText('Acceptée', { exact: true })).toBeVisible();

  // --- Web : le superviseur voit l'acceptation dans l'historique.
  await page.reload();
  await expect(page.getByText(/Acceptation — Affectée → Acceptée/)).toBeVisible();

  // --- T12 : un agent d'une autre agence ne peut pas ouvrir la mission par son URL.
  const intruder = await browser.newContext({
    ...devices['Galaxy S9+'],
    viewport: { width: 360, height: 740 },
  });
  const other = await intruder.newPage();
  await other.goto(`${MOBILE}/login`);
  await other.getByLabel('Matricule ou adresse e-mail').fill('AGT-004');
  await other.getByLabel('Mot de passe').fill(password);
  await other.getByRole('button', { name: 'Se connecter' }).click();
  await expect(other).toHaveURL(/\/today$/);
  await other.goto(`${MOBILE}/missions/${missionId}`);
  await expect(other.getByRole('alert')).toHaveText(
    'Mission introuvable ou hors de votre périmètre.',
  );

  await Promise.all([web.close(), mobile.close(), intruder.close()]);
});

test('Le planning affiche les compteurs calculés depuis la base', async ({ browser }) => {
  const web = await browser.newContext({
    ...devices['Desktop Chrome'],
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
  });
  const page = await web.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel('Matricule ou adresse e-mail').fill('CHF-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByRole('link', { name: 'Planning' }).click();
  await expect(page.getByRole('heading', { name: 'Planning' })).toBeVisible();
  const total = page.getByRole('link', { name: /^Total/ });
  await expect(total).toBeVisible();
  expect(Number((await total.locator('div').nth(1).textContent())!.trim())).toBeGreaterThan(0);
  await page.getByLabel('Vue').selectOption('week');
  await expect(page.getByText(/Semaine du/)).toBeVisible();
  await web.close();
});
