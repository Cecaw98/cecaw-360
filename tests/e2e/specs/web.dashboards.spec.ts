// Tableaux de bord Direction, Recouvrement et comparatif des agences (§4.30–4.31, F-022) :
// chiffres affichés identiques à l'API, liens vers les listes détaillées.
import { expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';

test('la Direction consulte les tableaux de bord consolidés', async ({ page }) => {
  const api = await request.newContext();
  expect(
    (await api.post(`${API}/auth/login`, { data: { identifier: 'DG-01', password } })).ok(),
  ).toBe(true);
  const overview = await (await api.get(`${API}/dashboard/overview`)).json();
  const planned = overview.tiles.find((t: { code: string }) => t.code === 'MISSIONS_PLANNED');
  const recovery = await (await api.get(`${API}/dashboard/recovery`)).json();
  const k06 = recovery.kpis.find((k: { code: string }) => k.code === 'K06');

  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill('DG-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

  const tiles = page.getByLabel('Chiffres clés');
  await expect(tiles.getByRole('link')).toHaveCount(overview.tiles.length);
  await expect(
    tiles.getByRole('link', {
      name: `Missions planifiées : ${planned.value.toLocaleString('fr-FR')}`,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('figure', { name: 'Évolution de l’activité (par jour)' }),
  ).toBeVisible();
  await page.getByText('Voir les données en tableau').first().click();
  await expect(
    page.getByRole('table', { name: 'Évolution de l’activité (par jour)' }),
  ).toBeVisible();

  // Une tuile ouvre la liste détaillée correspondante.
  await tiles.getByRole('link', { name: /Missions en retard/ }).click();
  await expect(page).toHaveURL(/\/missions\?late=true/);

  await page.goto('/dashboard');
  await page
    .getByLabel('Chiffres clés')
    .getByRole('link', { name: /Contre-visites à réaliser/ })
    .click();
  await expect(page).toHaveURL(/\/verifications\?status=DRAFT/);
  await expect(page.getByRole('combobox', { name: 'Avancement' })).toHaveValue('DRAFT');

  await page.goto('/dashboard/recovery');
  await expect(page.getByRole('heading', { name: 'Tableau de bord Recouvrement' })).toBeVisible();
  await expect(page.getByLabel(/^K06 — /)).toContainText(`${k06.value.toLocaleString('fr-FR')} %`);
  await expect(page.getByText('Répartition par agent')).toBeVisible();

  await page.goto('/dashboard/agencies');
  await expect(
    page.getByRole('table', { name: 'Indicateurs par agence' }).locator('tbody tr'),
  ).toHaveCount(6);
  await api.dispose();
});
