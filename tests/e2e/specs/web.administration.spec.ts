import { expect, test, type Page } from '@playwright/test';
async function login(page: Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
test('administration : configuration et tâche projet conservée après rechargement', async ({
  page,
}) => {
  await login(page, 'ADF-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Administration', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Administration', exact: true })
    .getByRole('link', { name: 'Configurations', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Configurations métier' })).toBeVisible();
  await expect(page.getByLabel('Précision GPS maximale acceptée (mètres)')).toHaveValue('50');
  const setting = page.locator('form').filter({ has: page.locator('#MAX_GPS_ACCURACY_METERS') });
  await setting.locator('input[type="number"]').fill('51');
  await setting.getByLabel('Motif de modification').fill('Vérification de la configuration');
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/admin/settings/MAX_GPS_ACCURACY_METERS') &&
        r.request().method() === 'PUT' &&
        r.status() === 200,
    ),
    setting.getByRole('button', { name: 'Enregistrer', exact: true }).click(),
  ]);
  await expect(setting.locator('input[type="number"]')).toHaveValue('51');
  await page.reload();
  await expect(page.locator('#MAX_GPS_ACCURACY_METERS')).toHaveValue('51');
  await setting.locator('input[type="number"]').fill('50');
  await setting
    .getByLabel('Motif de modification')
    .fill('Restauration de la valeur de démonstration');
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/admin/settings/MAX_GPS_ACCURACY_METERS') &&
        r.request().method() === 'PUT' &&
        r.status() === 200,
    ),
    setting.getByRole('button', { name: 'Enregistrer', exact: true }).click(),
  ]);
  await expect(setting.locator('input[type="number"]')).toHaveValue('50');

  await page
    .getByRole('navigation', { name: 'Administration', exact: true })
    .getByRole('link', { name: 'Tableau de bord du projet' })
    .click();
  await page.getByRole('button', { name: 'Nouvelle tâche' }).click();
  const title = `Recette administration ${Date.now()}`;
  await page.getByLabel('Titre', { exact: true }).fill(title);
  await page.getByLabel('Responsable', { exact: true }).fill('Équipe CECAW');
  await page.getByRole('button', { name: 'Créer la tâche' }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page
    .getByRole('region', { name: 'À faire', exact: true })
    .getByRole('button', { name: 'Modifier / déplacer' })
    .first()
    .click();
  await page.getByLabel('Statut', { exact: true }).selectOption('IN_PROGRESS');
  await page.getByLabel('Motif de modification', { exact: true }).fill('Début de la recette');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'En cours', exact: true })
      .getByRole('heading', { name: title }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByRole('region', { name: 'En cours', exact: true })
      .getByRole('heading', { name: title }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('kanban-projet.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(
    page
      .getByRole('navigation', { name: 'Navigation mobile' })
      .getByRole('link', { name: 'Administration', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
test('un agent consulte son Kanban de missions et ne voit pas Administration', async ({ page }) => {
  await login(page, 'AGT-001');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('link', { name: 'Administration', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Suivi des missions' }).click();
  await expect(page.getByRole('heading', { name: 'Suivi des missions' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Suivi des missions par statut' })).toBeVisible();
  await page.goto('/admin/project');
  await expect(page.getByText('Accès réservé à l’administration.')).toBeVisible();
});
