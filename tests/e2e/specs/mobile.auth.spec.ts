import { expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;

test.describe('PWA mobile — connexion (360 × 740)', () => {
  test('expose un manifeste installable', async ({ page, request }) => {
    await page.goto('/login');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const manifest = await (await request.get(href!)).json();
    expect(manifest).toMatchObject({ lang: 'fr', display: 'standalone', start_url: '/today' });
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
  });

  test("un agent se connecte et arrive sur ses missions du jour", async ({ page }) => {
    await page.goto('/today');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Matricule ou adresse e-mail').fill('AGT-001');
    await page.getByLabel('Mot de passe').fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByText('Agent terrain · Agence Douala Akwa')).toBeVisible();
    await expect(page.getByText('En ligne')).toBeVisible();
    await expect(page.getByText('DÉMONSTRATION — DONNÉES FICTIVES')).toBeVisible();
  });

  test('signale la perte de réseau sur l’écran de connexion', async ({ page, context }) => {
    await page.goto('/login');
    await context.setOffline(true);
    await expect(page.getByText(/Vous êtes hors connexion/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeDisabled();
    await context.setOffline(false);
  });
});
