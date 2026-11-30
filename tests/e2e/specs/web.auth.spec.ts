import { expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;

test.describe('Web — connexion', () => {
  test('redirige vers la connexion sans session', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('DÉMONSTRATION — DONNÉES FICTIVES')).toBeVisible();
    // Aucun faux logo : le fichier fourni par CECAW (public/branding/logo.svg) s'affiche,
    // et à défaut un emplacement neutre.
    await expect(
      page.getByRole('img', { name: 'CECAW FINANCE S.A.' }).or(page.getByText('Logo CECAW')),
    ).toBeVisible();
  });

  test('affiche une erreur explicite pour un mauvais mot de passe', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Matricule ou adresse e-mail').fill('CHF-02');
    await page.getByLabel('Mot de passe').fill('mauvais');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    // Next.js ajoute sa propre région role="alert" (annonceur de route) : on cible le message.
    await expect(
      page.getByRole('alert').filter({ hasText: 'Identifiant ou mot de passe incorrect.' }),
    ).toBeVisible();
  });

  test("un chef d'agence se connecte, voit son seul périmètre puis se déconnecte", async ({
    page,
    context,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Matricule ou adresse e-mail').fill('CHF-01');
    await page.getByLabel('Mot de passe').fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Tableau de bord', exact: true })).toBeVisible();
    await expect(page.getByText('Agence Douala Akwa').first()).toBeVisible();
    await expect(page.getByText('Agence Douala Bonabéri')).toHaveCount(0);

    // Aucun jeton accessible au JavaScript de la page.
    const cookies = await context.cookies('http://localhost:4000');
    expect(cookies.find((c) => c.name === 'cecaw_at')?.httpOnly).toBe(true);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/eyJ/);

    // Le rechargement conserve la session (cookies), puis la déconnexion la révoque.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Tableau de bord', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Se déconnecter/ }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });
});
