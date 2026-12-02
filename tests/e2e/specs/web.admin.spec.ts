// Administration minimale et journal d'audit (F-023, D-030) : création d'un compte, connexion
// avec le mot de passe provisoire, désactivation (session fermée), trace dans le journal.
import { expect, test, type Page } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const code = `E2E-${Date.now().toString(36).toUpperCase()}`;

async function loginAs(page: Page, id: string, pwd = password) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(id);
  await page.getByLabel('Mot de passe').fill(pwd);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('création, connexion, désactivation et trace d’audit', async ({ page, browser }) => {
  await loginAs(page, 'AIT-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Administration', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Administration', exact: true })
    .getByRole('link', { name: 'Utilisateurs et habilitations' })
    .click();
  await page.getByRole('button', { name: 'Nouveau compte' }).click();
  await page.getByLabel('Matricule').fill(code);
  await page.getByLabel('Prénom').fill('Essai');
  await page.getByLabel('Nom', { exact: true }).fill('Recette');
  await page.getByLabel('Adresse e-mail').fill(`${code.toLowerCase()}@demo.cecaw.invalid`);
  await page.getByRole('checkbox', { name: 'Agent terrain' }).check();
  await page
    .getByLabel('Agence de rattachement')
    .selectOption({ label: 'AG-01 — Agence Douala Akwa' });
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByText('affiché une seule fois')).toBeVisible();
  const temporary = (await page.getByLabel('Mot de passe provisoire').textContent())!.trim();

  // Le nouvel agent se connecte (sur le web, comme n'importe quel profil).
  const other = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Douala' });
  const agent = await other.newPage();
  await loginAs(agent, code, temporary);

  await page.getByRole('link', { name: 'Ouvrir la fiche' }).click();
  await page.getByRole('button', { name: 'Désactiver le compte' }).click();
  await page.getByLabel('Motif (obligatoire)').fill('Fin de mission (recette E2E)');
  await page.getByRole('button', { name: 'Désactiver', exact: true }).click();
  await expect(page.getByText('Désactivé', { exact: true })).toBeVisible();

  // Session de l'agent fermée : retour à la connexion.
  await agent.reload();
  await expect(agent).toHaveURL(/\/login/);
  await other.close();

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await loginAs(page, 'CTL-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Journal d’audit' })
    .click();
  await page.getByLabel('Type d’action').selectOption('USER_DEACTIVATED');
  await expect(page.getByText('Motif : Fin de mission (recette E2E)')).toBeVisible();
  await page.getByRole('button', { name: 'Vérifier l’intégrité de la chaîne' }).click();
  await expect(page.getByText(/Chaîne intègre/)).toBeVisible();
});
