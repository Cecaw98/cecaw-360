// T11 — Import contrôlé d'une extraction fictive (F-024, D-029) : vérification sans écriture,
// import, rejet motivé visible, même fichier refusé ensuite ; consultation sans exécution.
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const CLIENTS = resolve(
  import.meta.dirname,
  '../../../docs/demo/imports/DEMO_CLOUDBANK_clients.csv',
);
/** Date d'arrêté antérieure au snapshot du jeu pédagogique (D-029). */
const SNAPSHOT = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);

async function loginAs(page: Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function chooseFile(page: Page) {
  await page.getByLabel('Données').selectOption('CLIENT');
  await page.getByLabel('Date d’arrêté').fill(SNAPSHOT);
  await page.getByLabel('Fichier (CSV « ; » ou JSON)').setInputFiles(CLIENTS);
}

test('l’administrateur IT vérifie puis importe un fichier fictif ; le même fichier est ensuite refusé', async ({
  page,
}) => {
  await loginAs(page, 'AIT-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Imports' })
    .click();
  await expect(page.getByRole('heading', { name: 'Imports des référentiels' })).toBeVisible();

  await chooseFile(page);
  await expect(page.getByRole('button', { name: 'Importer' })).toBeDisabled();
  await page.getByRole('button', { name: 'Vérifier le fichier' }).click();
  const result = page.getByRole('region', { name: 'Résultat de la vérification' });
  await expect(result).toContainText(
    '5 ligne(s) lue(s) : 4 à créer, 0 à mettre à jour, 1 rejetée(s)',
  );
  await expect(result).toContainText('UNKNOWN_AGENCY');

  await page.getByRole('button', { name: 'Importer' }).click();
  await expect(page).toHaveURL(/\/imports\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', { name: 'Import DEMO_CLOUDBANK_clients.csv' }),
  ).toBeVisible();
  await expect(page.getByText('Code d’agence inconnu.')).toBeVisible();

  await page.getByRole('link', { name: '← Tous les imports' }).click();
  await chooseFile(page);
  await page.getByRole('button', { name: 'Vérifier le fichier' }).click();
  await expect(page.getByText('Ce fichier a déjà été importé')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Importer' })).toBeDisabled();
});

test('le contrôle consulte les imports sans pouvoir en lancer ; un superviseur n’y a pas accès', async ({
  page,
}) => {
  await loginAs(page, 'CTL-01');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Imports' }).click();
  await expect(page.getByRole('heading', { name: 'Historique' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vérifier le fichier' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await loginAs(page, 'SUP-01');
  await expect(nav.getByRole('link', { name: 'Imports' })).toHaveCount(0);
});

test('modèles de chargement (D-039) : modèle CSV conforme au contrat et dictionnaire des colonnes', async ({
  page,
}) => {
  await loginAs(page, 'AIT-01');
  await page.goto('/imports');
  await page.getByLabel('Modèle pour').selectOption('LOAN');
  await expect(
    page.getByRole('table', { name: /Dictionnaire des colonnes — Crédits/ }),
  ).toContainText('jours_retard');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger le modèle CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('MODELE_credits.csv');
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const lines = Buffer.concat(chunks)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r\n/);
  expect(lines[0]).toBe('# DONNEES FICTIVES');
  expect(lines[1]).toBe('identifiant_credit;identifiant_client;encours;statut_credit;jours_retard');
});
