import { expect, test, request, type Page, type BrowserContext } from '@playwright/test';
const API = process.env.CECAW_TEST_API_URL ?? 'http://localhost:4000/api/v1';
async function login(page: Page, code = 'AGT-001') {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}
async function fillPlaces(page: Page, context: BrowserContext, businessName: string) {
  await page.getByRole('link', { name: 'Prospect +' }).click();
  await page.getByLabel('Nom *', { exact: true }).fill('Fictif');
  await page.getByLabel('Prénom *', { exact: true }).fill('Recette');
  await page.getByLabel('Nom commercial').fill(businessName);
  const business = page.getByRole('group', { name: 'Lieu d’activité', exact: true });
  await business.getByLabel('Adresse ou repère *').fill('Marché fictif, stand 12');
  await context.setGeolocation({ latitude: 4.05, longitude: 9.7, accuracy: 12 });
  await business.getByRole('button', { name: 'Enregistrer ma position actuelle' }).click();
  await expect(business.getByRole('status')).toContainText('précision 12 m');
  const home = page.getByRole('group', { name: 'Domicile', exact: true });
  await home.getByRole('checkbox', { name: 'Renseigner le domicile' }).check();
  await home.getByLabel('Adresse ou repère *').fill('Domicile fictif, rue 4');
  await context.setGeolocation({ latitude: 4.08, longitude: 9.73, accuracy: 18 });
  await home.getByRole('button', { name: 'Enregistrer ma position actuelle' }).click();
  await expect(home.getByRole('status')).toContainText('précision 18 m');
}
async function supervisor() {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/auth/login`, {
    data: { identifier: 'SUP-01', password: process.env.DEMO_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  return ctx;
}
test('domicile et activité hors ligne, envoi automatique au retour du réseau sans clic', async ({
  page,
  context,
}) => {
  await login(page);
  const name = `Deux lieux auto ${Date.now()}`;
  await fillPlaces(page, context, name);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Enregistrer le prospect' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(
    page.getByText('Synchronisation automatique activée.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Synchroniser maintenant' })).toHaveCount(0);
  await expect(
    page.getByLabel('Opérations non confirmées').getByText(name, { exact: false }),
  ).toBeVisible();
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/prospects') && r.request().method() === 'POST',
  );
  await context.setOffline(false);
  const sent = await response;
  expect(sent.status()).toBe(201);
  const prospect = await sent.json();
  expect(prospect.locations).toHaveLength(2);
  expect(prospect.locations[0]).toMatchObject({
    locationType: 'BUSINESS',
    latitude: 4.05,
    longitude: 9.7,
  });
  expect(prospect.locations[1]).toMatchObject({
    locationType: 'HOME',
    latitude: 4.08,
    longitude: 9.73,
  });
  await expect(
    page.getByText('Toutes vos opérations sont confirmées par le serveur.'),
  ).toBeVisible();
  const office = await supervisor();
  const records = await (await office.get(`${API}/prospects?q=${encodeURIComponent(name)}`)).json();
  expect(
    records.items.filter((p: { businessName: string }) => p.businessName === name),
  ).toHaveLength(1);
  await office.dispose();
  await page.screenshot({
    path: test.info().outputPath('synchronisation-automatique.png'),
    fullPage: true,
  });
});
test('le service worker transmet sans JavaScript de page actif', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  let registrations: { registrationId: string; scopeURL: string; isDeleted: boolean }[] = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => {
    registrations = event.registrations;
  });
  await cdp.send('ServiceWorker.enable');
  await login(page);
  const origin = new URL(page.url()).origin;
  const name = `Arrière plan ${Date.now()}`;
  await fillPlaces(page, context, name);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Enregistrer le prospect' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect
    .poll(
      () =>
        registrations.find((r) => !r.isDeleted && r.scopeURL.startsWith(origin))?.registrationId,
    )
    .toBeTruthy();
  const registrationId = registrations.find(
    (r) => !r.isDeleted && r.scopeURL.startsWith(origin),
  )!.registrationId;
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: true });
  await context.setOffline(false);
  await cdp.send('ServiceWorker.dispatchSyncEvent', {
    origin,
    registrationId,
    tag: 'cecaw360-outbox',
    lastChance: false,
  });
  const office = await supervisor();
  await expect
    .poll(
      async () => {
        const result = await (
          await office.get(`${API}/prospects?q=${encodeURIComponent(name)}`)
        ).json();
        return result.items.filter((p: { businessName: string }) => p.businessName === name).length;
      },
      { timeout: 30000 },
    )
    .toBe(1);
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
  await office.dispose();
});
test('un administrateur transverse ne voit pas une saisie terrain inutilisable', async ({
  page,
}) => {
  await login(page, 'ADF-01');
  await expect(page.getByRole('link', { name: 'Prospect +' })).toHaveCount(0);
  await page.goto('/prospects/new');
  await expect(page.getByRole('alert')).toContainText('Ce compte ne peut pas créer de prospect');
});
