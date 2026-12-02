import { createPrismaClient, assertDatabaseKind } from '@cecaw/database';
// Terminaux sur le terrain (D-042) : dernières positions ponctuelles et parcours reconstitué,
// réservés à l'encadrement ; aucun suivi continu.
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.beforeAll(async () => {
  const url = process.env.TEST_DATABASE_URL!;
  await assertDatabaseKind(url, 'TEST');
  const db = createPrismaClient(url);
  try {
    const agent = await db.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-001' } });
    const agency = await db.agency.findUniqueOrThrow({ where: { code: 'AG-01' } });
    const kind = await db.missionType.findUniqueOrThrow({ where: { code: 'RECOVERY_VISIT' } });
    const client = await db.clientReference.findFirstOrThrow({ where: { agencyId: agency.id } });
    const mission = await db.mission.create({
      data: {
        reference: `E2E-POS-${Date.now()}`,
        title: 'Relevés ponctuels fictifs de recette',
        agencyId: agency.id,
        missionTypeId: kind.id,
        targetType: 'CLIENT',
        targetId: client.id,
        assignedToId: agent.id,
        status: 'IN_PROGRESS',
      },
    });
    await db.visit.create({
      data: {
        missionId: mission.id,
        agentId: agent.id,
        deviceId: 'e2e-position-terminal',
        checkInAtDevice: new Date(Date.now() - 5400000),
        checkInReceivedAtServer: new Date(Date.now() - 5399000),
        checkInLatitude: 4.05,
        checkInLongitude: 9.7,
        checkInAccuracyMeters: 12,
        checkOutAtDevice: new Date(Date.now() - 3600000),
        checkOutReceivedAtServer: new Date(Date.now() - 3599000),
        checkOutLatitude: 4.06,
        checkOutLongitude: 9.71,
        checkOutAccuracyMeters: 10,
      },
    });
  } finally {
    await db.$disconnect();
  }
});

test('le superviseur voit les dernières positions puis le parcours du jour d’un agent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'SUP-01');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Terminaux sur le terrain' })
    .click();
  await expect(page.getByRole('heading', { name: 'Terminaux sur le terrain' })).toBeVisible();
  await expect(page.getByText(/Aucun suivi continu/)).toBeVisible();
  await page.getByLabel('Dernière position recherchée sur').selectOption('30');
  await expect(page.getByRole('region', { name: 'Carte des dernières positions' })).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  const rows = page
    .getByRole('table', { name: 'Dernière position connue par agent' })
    .locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('terminaux.png'), fullPage: true });

  await rows
    .filter({ hasText: 'AGT-001' })
    .first()
    .getByRole('button', { name: 'Voir le parcours du jour' })
    .click();
  await expect(page.getByRole('region', { name: 'Résumé du parcours' })).toContainText(
    'pas le chemin réellement emprunté',
  );
  await expect(page.getByRole('region', { name: 'Carte du parcours' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '1', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('parcours.png'), fullPage: true });
});

test('un agent terrain n’a ni le menu ni l’accès aux positions', async ({ page }) => {
  await login(page, 'AGT-001');
  await expect(
    page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Terminaux sur le terrain' }),
  ).toHaveCount(0);
  await page.goto('/field-map');
  await expect(
    page.getByText('Votre profil ne permet pas de consulter les positions.'),
  ).toBeVisible();
});

test('hydratation : les attributs d’une extension sur html ne perturbent pas la carte', async ({
  page,
}) => {
  const hydration: string[] = [];
  const errors: string[] = [];
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /hydrat|server rendered HTML|server-rendered HTML/i.test(message.text())
    )
      hydration.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const inject = () => {
      const root = document.documentElement;
      if (!root) return false;
      root.setAttribute('data-lt-installed', 'true');
      root.setAttribute('suppresshydrationwarning', 'true');
      return true;
    };
    if (!inject()) {
      const observer = new MutationObserver(() => {
        if (inject()) observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    }
  });
  await login(page, 'SUP-01');
  await page.goto('/field-map');
  await expect(
    page.getByRole('heading', { name: 'Terminaux sur le terrain', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('data-lt-installed', 'true');
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/field-positions/latest?') &&
        new URL(response.url()).searchParams.get('days') === '30' &&
        response.ok(),
    ),
    page.getByLabel('Dernière position recherchée sur').selectOption('30'),
  ]);
  await expect(
    page.getByRole('table', { name: 'Dernière position connue par agent' }),
  ).toBeVisible();
  expect(hydration).toEqual([]);
  expect(errors).toEqual([]);
});
