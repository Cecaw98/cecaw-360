// Tableau croisé des indicateurs (D-039 lot C, D-041) : bascule depuis les fiches, lignes au
// choix, total recalculé, K06–K08 non ventilables par agent.
import { expect, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;

test('la direction consulte K01–K10 en tableau croisé par agence puis par agent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill('DG-01');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/kpis');
  await page.getByRole('button', { name: 'Tableau croisé' }).click();
  const table = page.getByRole('table', { name: /Indicateurs par agence/ });
  await expect(table).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Total (recalculé)' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /K06/ })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('tableau-croise-agences.png'),
    fullPage: true,
  });

  await page.getByLabel('Lignes').selectOption('agent');
  const byAgent = page.getByRole('table', { name: /Indicateurs par agent/ });
  await expect(byAgent).toBeVisible();
  await expect(byAgent.getByText('Non ventilable').first()).toBeVisible();

  await page.getByRole('checkbox', { name: 'K06' }).uncheck();
  // Masquer une colonne ne relance aucun calcul : le tableau reste affiché.
  await expect(byAgent).toBeVisible();
  await expect(byAgent.getByRole('columnheader', { name: /K06/ })).toHaveCount(0);
  await expect(byAgent.getByRole('columnheader', { name: /K05/ })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('tableau-croise-agents.png'),
    fullPage: true,
  });
});
