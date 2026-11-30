// Recouvrement (F-019, F-020, T08) : la couverture affichée est celle calculée par l'API depuis
// la base ; une promesse échue « À VÉRIFIER » n'est validée que par un tiers, avec une source.
import { expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';

test('le contrôle consulte la couverture des débiteurs et vérifie une promesse', async ({
  page,
}) => {
  const api = await request.newContext();
  expect(
    (await api.post(`${API}/auth/login`, { data: { identifier: 'CTL-01', password } })).ok(),
  ).toBe(true);
  const coverage = await (await api.get(`${API}/recovery/coverage`)).json();
  expect(coverage.state).toBe('OK');

  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill('CTL-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Recouvrement' })
    .click();
  await expect(page.getByRole('heading', { name: 'Recouvrement' })).toBeVisible();

  const stats = page.getByLabel('Couverture des débiteurs');
  await expect(stats).toContainText(String(coverage.population));
  await expect(stats).toContainText(`${coverage.coverageRate.value.toLocaleString('fr-FR')} %`);
  await expect(stats).toContainText(`${coverage.contactRate.value.toLocaleString('fr-FR')} %`);
  await expect(page.getByText(/Période d’intervention/)).toBeVisible();

  await page.getByRole('tab', { name: 'Promesses de paiement' }).click();
  await page.getByLabel('Statut de la promesse').selectOption('PENDING_VERIFICATION');
  const row = page.getByRole('row').filter({ hasText: 'À VÉRIFIER' }).first();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Vérifier' }).click();
  await page.getByLabel('Résultat constaté').selectOption('DISPUTED');
  await page.getByLabel('Montant constaté (FCFA)').fill('0');
  await page.getByLabel('Source (référence du relevé)').fill('Relevé fictif RLV-E2E-001');
  await page.getByRole('button', { name: 'Enregistrer la vérification' }).click();
  await page.getByLabel('Statut de la promesse').selectOption('DISPUTED');
  await expect(page.getByText('Relevé fictif RLV-E2E-001')).toBeVisible();
  await api.dispose();
});
