import { test, expect, type Page } from '@playwright/test';
const MOBILE = process.env.CECAW_TEST_MOBILE_URL ?? 'http://localhost:3101';
async function login(page: Page, code: string, mobile = false) {
  await page.goto(mobile ? MOBILE + '/login' : '/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(mobile ? /\/today$/ : /\/dashboard$/);
}
const help = (page: Page) => page.getByRole('dialog', { name: 'Aide', exact: true });
test('web : orientations de la carte, pages liées en bas, clavier et changement de contexte', async ({
  page,
}) => {
  await login(page, 'AIT-01');
  await page.goto('/field-map');
  const trigger = page.getByRole('button', { name: 'Aide de cette page', exact: true });
  await trigger.click();
  const panel = help(page);
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole('heading', { name: 'Terminaux sur le terrain', exact: true }),
  ).toBeVisible();
  await expect(panel.getByText(/à vol d’oiseau/)).toBeVisible();
  const related = panel.getByRole('navigation', { name: 'Pages liées', exact: true });
  await related.scrollIntoViewIfNeeded();
  await expect(
    related.getByRole('link', { name: 'Configurations métier', exact: true }),
  ).toHaveAttribute('href', '/admin/configurations');
  const orientation = await panel
    .getByRole('region', { name: 'Orientations', exact: true })
    .boundingBox();
  const links = await related.boundingBox();
  expect(links!.y).toBeGreaterThan(orientation!.y);
  await page.screenshot({ path: test.info().outputPath('aide-carte-pages-liees.png') });
  await page.keyboard.press('Escape');
  await expect(panel).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await panel
    .getByRole('navigation', { name: 'Pages liées' })
    .getByRole('link', { name: 'Missions', exact: true })
    .click();
  await expect(page).toHaveURL(/\/missions$/);
  await expect(page.getByRole('button', { name: 'Aide de cette page' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.getByRole('button', { name: 'Aide de cette page' }).click();
  await expect(help(page).getByRole('heading', { name: 'Missions', exact: true })).toBeVisible();
});
test('web : recherche sans accents et liens filtrés par habilitations', async ({ page }) => {
  await login(page, 'AGT-001');
  await page.goto('/clients');
  await page.getByRole('button', { name: 'Aide de cette page' }).click();
  const panel = help(page);
  const search = panel.getByRole('searchbox', { name: 'Rechercher dans l’aide' });
  await search.fill('habilitation');
  await expect(panel.getByRole('button', { name: /^Rôles et permissions/ })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /^Configurations métier/ })).toHaveCount(0);
  await search.fill('credit');
  await panel.getByRole('button', { name: /^Suivi du portefeuille/ }).click();
  await expect(
    panel.getByRole('heading', { name: 'Suivi du portefeuille', exact: true }),
  ).toBeVisible();
  await expect(
    panel
      .getByRole('navigation', { name: 'Pages liées' })
      .getByRole('link', { name: 'Configurations métier' }),
  ).toHaveCount(0);
  await panel.getByRole('link', { name: 'Aller à la page' }).click();
  await expect(page).toHaveURL(/\/portfolio$/);
});
test('web : une aide de création conserve les données non enregistrées et garde le focus dans la modale', async ({
  page,
}) => {
  await login(page, 'AGT-001');
  await page.goto('/prospects/new');
  await page.getByLabel('Prénom', { exact: true }).fill('Saisie à conserver');
  await page.getByRole('button', { name: 'Aide de cette page' }).click();
  const panel = help(page);
  await expect(panel.getByRole('heading', { name: 'Nouveau prospect', exact: true })).toBeVisible();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await panel.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
  await panel.getByRole('button', { name: 'Fermer l’aide' }).click();
  await expect(panel).not.toBeVisible();
  await expect(page.getByLabel('Prénom', { exact: true })).toHaveValue('Saisie à conserver');
});
test('connexion : aide disponible sans exposer le catalogue authentifié', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Aide de cette page' }).click();
  const panel = help(page);
  await expect(panel.getByRole('heading', { name: 'Se connecter', exact: true })).toBeVisible();
  await panel.getByRole('searchbox', { name: 'Rechercher dans l’aide' }).fill('credit');
  await expect(panel.getByRole('status')).toContainText('0 guide');
  await panel.getByRole('button', { name: 'Fermer l’aide' }).click();
  await expect(page.getByLabel('Mot de passe', { exact: true })).toHaveValue('');
});
test('mobile : bulle au-dessus du menu, fenêtre compacte et aide hors réseau', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'AGT-001', true);
  const trigger = page.getByRole('button', { name: 'Aide de cette page' });
  const bubble = await trigger.boundingBox();
  const nav = await page.getByRole('navigation', { name: 'Navigation', exact: true }).boundingBox();
  expect(bubble!.y + bubble!.height).toBeLessThan(nav!.y);
  await trigger.click();
  const panel = help(page);
  await expect(panel.getByRole('heading', { name: 'Accueil', exact: true })).toBeVisible();
  await panel.getByRole('searchbox', { name: 'Rechercher dans l’aide' }).fill('synchro');
  await panel.getByRole('button', { name: /^Synchronisation mobile/ }).click();
  await panel.getByRole('link', { name: 'Aller à la page' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Aide de cette page' }).click();
  await expect(
    help(page).getByRole('heading', { name: 'Synchronisation mobile', exact: true }),
  ).toBeVisible();
  await help(page).getByRole('searchbox', { name: 'Rechercher dans l’aide' }).fill('domicile');
  await help(page)
    .getByRole('button', { name: /^Nouveau prospect/ })
    .click();
  await page.setViewportSize({ width: 320, height: 700 });
  const box = await help(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await help(page).getByRole('navigation', { name: 'Pages liées' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('aide-mobile-hors-ligne.png') });
  await help(page).getByRole('button', { name: 'Fermer l’aide' }).click();
  await context.setOffline(false);
});
