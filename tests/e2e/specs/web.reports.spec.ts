import { expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill('CHF-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('le chef d’agence consulte un rapport figé : cohérence expliquée, horodatages, empreinte vérifiée', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Rapports' })
    .click();
  await expect(page.getByRole('heading', { name: 'Rapports', exact: true })).toBeVisible();
  await page.locator('tbody tr a').first().click();
  await expect(page).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Soumis — figé')).toBeVisible();
  await expect(page.getByText('Cohérence GPS et temporelle')).toBeVisible();
  await expect(page.getByText('Réception par le serveur')).toBeVisible();
  await expect(page.getByText('Empreinte vérifiée')).toBeVisible();
  await expect(page.getByRole('button', { name: /PDF/ })).toBeVisible();
});

test('la page des lieux affiche la carte, la légende et la liste de repli', async ({ page }) => {
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Lieux' })
    .click();
  await expect(page.getByRole('heading', { name: 'Lieux' })).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Liste des lieux' }).locator('tbody tr').first(),
  ).toBeVisible();
  const firstRow = page.getByRole('table', { name: 'Liste des lieux' }).locator('tbody tr').first();
  const owner = (await firstRow.locator('td').first().innerText())
    .replace(/\s*(client|prospect)$/, '')
    .trim();
  await firstRow.click();
  await expect(page.getByRole('heading', { name: owner })).toBeVisible();
  // Historique du lieu (entrées motivées), ou mention d'un lieu importé sans historique.
  await expect(page.locator('ol li').first()).toBeVisible();
});
