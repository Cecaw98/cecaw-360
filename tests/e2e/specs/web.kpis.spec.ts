// Indicateurs K01 à K10 (§4.27–4.28) : valeurs affichées identiques à l'API, états de la règle 8
// affichés en clair (jamais « 0 % » pour une période sans données).
import { expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';

test('la Direction consulte les dix indicateurs, calculés depuis la base', async ({ page }) => {
  const api = await request.newContext();
  expect(
    (await api.post(`${API}/auth/login`, { data: { identifier: 'DG-01', password } })).ok(),
  ).toBe(true);
  const { items } = await (await api.get(`${API}/dashboard/kpis?codes=K06&codes=K08`)).json();
  const k06 = items.find((k: { code: string }) => k.code === 'K06');

  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill('DG-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Indicateurs' })
    .click();
  await expect(page.getByRole('heading', { name: 'Indicateurs' })).toBeVisible();

  const cards = page.getByLabel('Indicateurs').locator('[aria-label^="K"]');
  await expect(cards).toHaveCount(10);
  const card06 = page.getByLabel(/^K06 — /);
  await expect(card06).toContainText(`${k06.value.toLocaleString('fr-FR')} %`);
  await expect(card06).toContainText('Snapshot');
  await expect(page.getByLabel(/^K10 — /)).toContainText('provisoire');

  // Période sans aucune donnée : états explicites, jamais 0 %.
  await page.getByLabel('Du').fill('2020-01-01');
  await page.getByLabel('Au (inclus)').fill('2020-01-31');
  await expect(page.getByLabel(/^K01 — /)).toContainText('NON CALCULABLE');
  await expect(page.getByLabel(/^K09 — /)).toContainText('DONNÉES NON DISPONIBLES');
  await expect(page.getByLabel(/^K01 — /)).not.toContainText('0 %');

  await page.getByRole('button', { name: 'Rapport mensuel' }).click();
  await expect(page.getByRole('heading', { name: 'Rapport mensuel' })).toBeVisible();
  const monthInput = page.getByLabel('Mois du rapport');
  await monthInput.fill('2024-02');
  await expect(monthInput).toHaveValue('2024-02');
  await expect(page.getByLabel(/^K01 — /)).toContainText('01/02/2024');
  await expect(page.getByLabel(/^K01 — /)).toContainText('01/03/2024');
  await api.dispose();
});
