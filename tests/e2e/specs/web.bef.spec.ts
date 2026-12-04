import { test, expect, type Page } from '@playwright/test';
const doualaDayKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Douala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
async function login(page: Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
test('web : création d’une agence puis d’un agent rattaché', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AIT-01');
  await page.goto('/admin/agencies');
  await expect(page.getByLabel('Code agence', { exact: true })).toHaveCount(0);
  await page.getByLabel('Nom de l’agence', { exact: true }).fill('Agence fictive de recette');
  await page.getByLabel('Région', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Ville', { exact: true }).fill('Ville fictive');
  await page
    .getByLabel('Motif de création', { exact: true })
    .fill('Ouverture fictive pour recette automatisée');
  await page.screenshot({ path: test.info().outputPath('creation-agence.png'), fullPage: true });
  await page.getByRole('button', { name: 'Créer l’agence', exact: true }).click();
  const agencyStatus = page.getByRole('status').filter({ hasText: 'Agence créée' });
  await expect(agencyStatus).toBeVisible();
  const agencyText = (await agencyStatus.textContent()) ?? '';
  const agencyCode = agencyText.match(/AG-\d+/)?.[0];
  expect(agencyCode).toBeTruthy();
  await page.goto('/agents');
  await page.getByRole('link', { name: 'Nouvel agent', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Agent terrain', exact: true })).toBeChecked();
  await expect(page.getByLabel('Matricule', { exact: true })).toHaveCount(0);
  await page.getByLabel('Prénom', { exact: true }).fill('Agent');
  await page.getByLabel('Nom', { exact: true }).fill('Fictif');
  await page
    .getByLabel('Adresse e-mail', { exact: true })
    .fill(`e2e-agent-${Date.now()}@demo.cecaw.invalid`);
  await page
    .getByLabel('Agence de rattachement', { exact: true })
    .selectOption({ label: agencyCode + ' — Agence fictive de recette' });
  await page.getByRole('button', { name: 'Créer le compte', exact: true }).click();
  await expect(page.getByLabel('Mot de passe provisoire', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Compte créé : EMP-\d{6,}$/)).toBeVisible();
});
test('web : prospect avec domicile et activité, sans GPS', async ({ page }) => {
  await login(page, 'AGT-001');
  await page.goto('/prospects');
  await page.getByRole('link', { name: 'Nouveau prospect', exact: true }).click();
  await page.getByLabel('Prénom', { exact: true }).fill('Prospect');
  await page.getByLabel('Nom', { exact: true }).fill('Fictif ' + Date.now());
  await page
    .getByRole('group', { name: 'Lieu d’activité', exact: true })
    .getByLabel('Adresse ou repère', { exact: true })
    .fill('Lieu activité fictif web');
  const home = page.getByRole('group', { name: 'Domicile', exact: true });
  await home.getByRole('checkbox', { name: 'Renseigner ce lieu' }).check();
  await home.getByLabel('Adresse ou repère', { exact: true }).fill('Domicile fictif web');
  await page.getByRole('button', { name: 'Enregistrer le prospect', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Prospect enregistré' })).toBeVisible();
  await page.getByRole('link', { name: 'Ouvrir la fiche du prospect' }).click();
  await expect(page.getByText('Lieu activité fictif web', { exact: true })).toBeVisible();
  await expect(page.getByText('Domicile fictif web', { exact: true })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('prospect-web-deux-lieux.png'),
    fullPage: true,
  });
});
test('paramétrage : la période configurée pilote les dates par défaut du tableau de bord', async ({
  page,
}) => {
  await login(page, 'AIT-01');
  await page.goto('/admin/configurations');
  const form = page.locator('form').filter({ has: page.locator('#DEFAULT_ANALYSIS_PERIOD_DAYS') });
  await expect(form.locator('input[type=number]')).toBeVisible();
  const original = await form.locator('input[type=number]').inputValue();
  try {
    await form.locator('input[type=number]').fill('14');
    await form
      .getByLabel('Motif de modification', { exact: true })
      .fill('Recette du paramétrage global');
    await form.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(form.locator('input[type=number]')).toHaveValue('14');
    await expect(form.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
    await page.goto('/dashboard/kpis');
    const start = new Date(Date.parse(doualaDayKey(new Date()) + 'T00:00:00Z') - 13 * 86400000)
      .toISOString()
      .slice(0, 10);
    await expect(page.locator('input[type=date]').first()).toHaveValue(start);
    await page.screenshot({
      path: test.info().outputPath('periode-parametree.png'),
      fullPage: true,
    });
  } finally {
    await page.goto('/admin/configurations');
    await form.locator('input[type=number]').fill(original);
    await form
      .getByLabel('Motif de modification', { exact: true })
      .fill('Restauration de la configuration de recette');
    await form.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(form.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  }
});
