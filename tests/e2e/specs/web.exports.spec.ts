// Exports contrôlés (§4.32) : téléchargement réel, mentions obligatoires dans le fichier,
// export absent pour un profil sans permission.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;

async function loginAs(page: import('@playwright/test').Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('un chef d’agence télécharge le planning et les résultats par agence', async ({ page }) => {
  await loginAs(page, 'CHF-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Exports' })
    .click();
  await expect(page.getByRole('heading', { name: 'Exports' })).toBeVisible();

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Planning des missions (CSV)' }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/^planning-\d{4}-\d{2}-\d{2}\.csv$/);
  const content = await readFile((await csv.path())!, 'utf8');
  expect(content).toContain('Institution;CECAW FINANCE S.A.');
  expect(content).toContain('Périmètre;Agence Douala Akwa');
  expect(content).toContain('(CHF-01)');
  expect(content).toContain('DÉMONSTRATION — DONNÉES FICTIVES');
  await expect(page.getByRole('status').filter({ hasText: /ligne\(s\)/ })).toBeVisible();

  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Résultats par agence .*\(PDF\)/ }).click(),
  ]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  expect((await readFile((await pdf.path())!)).subarray(0, 4).toString()).toBe('%PDF');
});

test('un agent de recouvrement n’a pas accès aux exports', async ({ page }) => {
  await loginAs(page, 'REC-01');
  await expect(
    page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Exports' }),
  ).toHaveCount(0);
});
