import { test, expect, request, type Page } from '@playwright/test';
import { createPrismaClient, assertDatabaseKind } from '@cecaw/database';
const API = process.env.CECAW_TEST_API_URL ?? 'http://localhost:4000/api/v1';
const WEB = process.env.CECAW_TEST_WEB_URL ?? 'http://localhost:3000';
const name = `Client fictif terrain ${Date.now()}`;
let clientId: string;
let loanRef: string;
let loanId: string;
const missionLabel = `Suivi fictif ${Date.now()}`;
let agency: string;
async function login(page: Page, code: string, web = false) {
  await page.goto(web ? `${WEB}/login` : '/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(process.env.DEMO_PASSWORD!);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(web ? /\/dashboard$/ : /\/today$/);
}
async function adminApi() {
  const ctx = await request.newContext();
  const r = await ctx.post(`${API}/auth/login`, {
    data: { identifier: 'AIT-01', password: process.env.DEMO_PASSWORD },
  });
  expect(r.ok()).toBe(true);
  return { ctx, csrf: (await r.json()).csrfToken as string };
}
test.beforeAll(async () => {
  const url = process.env.TEST_DATABASE_URL!;
  await assertDatabaseKind(url, 'TEST');
  const db = createPrismaClient(url);
  try {
    agency = (await db.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
    const other = (await db.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-002' } })).id;
    const c = await db.clientReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceClientId: `E2E-C-${Date.now()}`,
        displayName: name,
        agencyId: agency,
        assignedAgentId: other,
        clientType: 'PARTICULIER',
        status: 'ACTIF',
      },
    });
    clientId = c.id;
    loanRef = `PRET-E2E-${Date.now()}`;
    const l = await db.loanReference.create({
      data: {
        clientId,
        agencyId: agency,
        sourceSystem: 'CLOUDBANK',
        sourceLoanId: loanRef,
        outstandingBalance: '125000.50',
        loanStatus: 'ACTIF',
        daysPastDue: 4,
        snapshotAt: new Date(),
      },
    });
    loanId = l.id;
    const guarantee = await db.guaranteeReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceGuaranteeId: `E2E-G-${Date.now()}`,
        loanId: l.id,
        guaranteeType: 'BIEN_FICTIF',
        snapshotAt: new Date(),
      },
    });
    await db.guarantorReference.create({
      data: {
        sourceSystem: 'CLOUDBANK',
        sourceGuarantorId: `E2E-CA-${Date.now()}`,
        loanId: l.id,
        name: 'Caution fictive E2E',
      },
    });
    await db.location.create({
      data: {
        ownerType: 'GUARANTEE',
        ownerId: guarantee.id,
        agencyId: agency,
        locationType: 'GUARANTEE',
        addressText: 'Bien de garantie fictif E2E',
        latitude: 4.05,
        longitude: 9.7,
        accuracyMeters: 12,
        verificationStatus: 'VISITED',
      },
    });
    const agent = await db.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-001' } });
    const kind = await db.missionType.findUniqueOrThrow({ where: { code: 'RECOVERY_VISIT' } });
    for (const status of ['ASSIGNED', 'CLOSED'] as const)
      await db.mission.create({
        data: {
          reference: `SUIVI-${status}-${Date.now()}`,
          title: missionLabel,
          agencyId: agency,
          targetType: 'CLIENT',
          targetId: clientId,
          missionTypeId: kind.id,
          assignedToId: agent.id,
          status,
          priority: status === 'ASSIGNED' ? 'URGENT' : 'NORMAL',
          scheduledStartAt: new Date(Date.now() + 86400000),
          scheduledEndAt: new Date(Date.now() + 90000000),
        },
      });
  } finally {
    await db.$disconnect();
  }
});
test('accueil carré, recherche client, prêts et localisations de caution hors ligne', async ({
  page,
  context,
}) => {
  await login(page, 'AGT-001');
  const shortcuts = page.getByRole('navigation', { name: 'Raccourcis terrain' });
  const tile = shortcuts.getByRole('link', { name: 'Clients et prêts' });
  const box = await tile.boundingBox();
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(2);
  await page.screenshot({ path: test.info().outputPath('mobile-accueil.png'), fullPage: true });
  await tile.click();
  await page.getByPlaceholder('Rechercher un client').fill(name);
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expect(page.getByRole('heading', { name: `Dossier ${loanRef}` })).toBeVisible();
  await expect(page.getByText('125 000,50 FCFA')).toBeVisible();
  await page.getByRole('button', { name: 'Localiser cette caution' }).click();
  const one = page.getByRole('group', { name: 'Lieu 1', exact: true });
  await one.getByLabel('Adresse ou repère', { exact: true }).fill('Domicile caution fictif');
  await one.getByRole('button', { name: 'Enregistrer la position de ce lieu' }).click();
  await expect(one.getByRole('status')).toContainText('Position captée');
  await page.getByRole('button', { name: 'Ajouter un autre lieu' }).click();
  const two = page.getByRole('group', { name: 'Lieu 2', exact: true });
  await two.getByLabel('Adresse ou repère', { exact: true }).fill('Activité caution fictive');
  await context.setGeolocation({ latitude: 4.08, longitude: 9.73, accuracy: 18 });
  await two.getByRole('button', { name: 'Enregistrer la position de ce lieu' }).click();
  await expect(two.getByRole('status')).toContainText('18 m');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Enregistrer les localisations' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  await expect(page.getByText('Localisations du client', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect(
    page.getByText('Toutes vos opérations sont confirmées par le serveur.'),
  ).toBeVisible();
  await page.goto(`/clients/${clientId}`);
  await expect(page.getByText(/Domicile caution fictif/)).toBeVisible();
  await expect(page.getByText(/Activité caution fictive/)).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('mobile-client-prets.png'),
    fullPage: true,
  });
});
test('fiche web : recherche, prêts et deux lieux client', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AGT-001', true);
  await page.goto(`${WEB}/clients`);
  await page.getByRole('textbox', { name: 'Rechercher un client', exact: true }).fill(name);
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: `Dossier ${loanRef}` })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter des localisations', exact: true }).click();
  await page
    .getByRole('group', { name: 'Lieu 1', exact: true })
    .getByLabel('Adresse ou repère', { exact: true })
    .fill('Domicile client web fictif');
  await page.getByRole('button', { name: 'Ajouter un autre lieu' }).click();
  await page
    .getByRole('group', { name: 'Lieu 2', exact: true })
    .getByLabel('Adresse ou repère', { exact: true })
    .fill('Activité client web fictive');
  await page.getByRole('button', { name: 'Enregistrer les localisations' }).click();
  await expect(page.getByText(/Domicile client web fictif/)).toBeVisible();
  await expect(page.getByText(/Activité client web fictive/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('web-client-prets.png'), fullPage: true });
});
test('matrice des habilitations avec motif, sauvegarde et restauration', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AIT-01', true);
  await page.goto(`${WEB}/admin/roles/AGENT_TERRAIN`);
  const box = page.getByRole('checkbox', { name: /location:create:AGENCY/ });
  await expect(box).toBeChecked();
  // D-039 : tout le catalogue est présenté, y compris hors du profil de référence.
  const outside = page.getByRole('checkbox', { name: /user:manage:AGENCY/ });
  await expect(outside).toBeVisible();
  await expect(outside).not.toBeChecked();
  await expect(outside).toBeEnabled();
  await expect(page.getByText('Hors profil de référence').first()).toBeVisible();
  await box.uncheck();
  await page
    .getByLabel('Motif de modification', { exact: true })
    .fill('Recette de la matrice terrain');
  await page.getByRole('button', { name: 'Enregistrer les habilitations' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrer les habilitations' })).toBeDisabled();
  await page.reload();
  await expect(box).not.toBeChecked();
  await box.check();
  await page
    .getByLabel('Motif de modification', { exact: true })
    .fill('Restauration des droits de recette');
  await page.getByRole('button', { name: 'Enregistrer les habilitations' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrer les habilitations' })).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('matrice-habilitations.png'),
    fullPage: true,
  });
  await page.goto(`${WEB}/admin/roles/ADMIN_IT`);
  const essential = page.getByRole('checkbox', { name: /role:manage:GLOBAL/ });
  await expect(essential).toBeChecked();
  await expect(essential).toBeDisabled();
  const optional = page.getByRole('checkbox', { name: /import:execute:AGENCY/ });
  await optional.uncheck();
  await page
    .getByLabel('Motif de modification', { exact: true })
    .fill('Modification du profil IT de recette');
  await page.getByRole('button', { name: 'Enregistrer les habilitations' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrer les habilitations' })).toBeDisabled();
  await page.reload();
  await expect(optional).not.toBeChecked();
  await expect(essential).toBeChecked();
  await optional.check();
  await page
    .getByLabel('Motif de modification', { exact: true })
    .fill('Restauration du profil IT de recette');
  await page.getByRole('button', { name: 'Enregistrer les habilitations' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrer les habilitations' })).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('permissions-administrateur-it.png'),
    fullPage: true,
  });
});
test('tableau projet : progression, filtres plateforme et vue module réels', async ({ page }) => {
  const api = await adminApi();
  const mod = `Recette-${Date.now()}`;
  for (const status of ['TODO', 'DONE']) {
    const created = await api.ctx.post(`${API}/admin/project/tasks`, {
      headers: { 'x-csrf-token': api.csrf },
      data: {
        title: `Tâche ${status} ${mod}`,
        module: mod,
        platforms: ['WEB'],
        tags: ['recette'],
        priority: 'HIGH',
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(created.ok()).toBe(true);
    if (status === 'DONE') {
      const c = await created.json();
      expect(
        (
          await api.ctx.patch(`${API}/admin/project/tasks/${c.id}`, {
            headers: { 'x-csrf-token': api.csrf },
            data: { status: 'DONE', revision: 1, reason: 'Validation fictive de recette' },
          })
        ).ok(),
      ).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1600, height: 1000 });
  await login(page, 'AIT-01', true);
  await page.goto(`${WEB}/admin/project`);
  await page.getByLabel('Filtrer par module', { exact: true }).fill(mod);
  await expect(page.getByText('50 %', { exact: true })).toBeVisible();
  await expect(page.getByText('2 tâche(s) affichée(s)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mobile terrain', exact: true }).click();
  await expect(page.getByText('0 tâche(s) affichée(s)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Web', exact: true }).click();
  await expect(page.getByText('2 tâche(s) affichée(s)', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('kanban-projet.png'), fullPage: true });
  await page.getByRole('button', { name: 'Par module', exact: true }).click();
  await expect(page.getByRole('heading', { name: mod, exact: true })).toBeVisible();
  await api.ctx.dispose();
});

test('gestion utilisateurs : recherche, coordonnées et mot de passe provisoire', async ({
  page,
}) => {
  const api = await adminApi();
  const code = `REC-${Date.now()}`;
  const created = await api.ctx.post(`${API}/admin/users`, {
    headers: { 'x-csrf-token': api.csrf },
    data: {
      employeeCode: code,
      firstName: 'Compte',
      lastName: 'Fictif',
      email: `${code}@demo.cecaw.invalid`,
      roles: ['AGENT_TERRAIN'],
      agencyId: agency,
      scopeAgencyIds: [agency],
    },
  });
  expect(created.ok()).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AIT-01', true);
  await page.goto(`${WEB}/admin/users`);
  await page.getByRole('textbox', { name: 'Rechercher un utilisateur' }).fill(code);
  await page.screenshot({
    path: test.info().outputPath('gestion-utilisateurs.png'),
    fullPage: true,
  });
  await page.getByRole('link', { name: code, exact: true }).click();
  await page.getByRole('button', { name: 'Modifier les coordonnées', exact: true }).click();
  await page.getByLabel('Téléphone', { exact: true }).fill('+237 000 987 654');
  await page.getByLabel('Motif', { exact: true }).fill('Correction du téléphone de recette');
  await page.getByRole('button', { name: 'Enregistrer les coordonnées' }).click();
  await expect(page.getByText(/000 987 654/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Réinitialiser le mot de passe', exact: true }).click();
  await page
    .getByLabel('Motif de réinitialisation', { exact: true })
    .fill('Recette de renouvellement du mot de passe');
  await page.getByRole('button', { name: 'Confirmer la réinitialisation' }).click();
  await expect(page.getByText(/Mot de passe provisoire/).first()).toBeVisible();
  await api.ctx.dispose();
});

test('IT accède aux écrans métier web et aux raccourcis terrain pour les formations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AIT-01', true);
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  for (const name of ['Missions', 'Rapports', 'Clients et prospects', 'Recouvrement'])
    await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  await page.goto(`${WEB}/admin/roles/ADMIN_IT`);
  await expect(page.getByRole('checkbox', { name: /report:create:AGENCY/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /threshold:manage:GLOBAL/ })).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('it-tous-profils.png'), fullPage: true });
  await page.context().clearCookies();
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'AIT-01');
  const shortcuts = page.getByRole('navigation', { name: 'Raccourcis terrain' });
  for (const name of ['Clients et prêts', 'Nouveau prospect', 'Mes missions', 'Rapport terrain'])
    await expect(shortcuts.getByRole('link', { name, exact: true })).toBeVisible();
  await shortcuts.getByRole('link', { name: 'Nouveau prospect', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Enregistrer le prospect', exact: true }),
  ).toBeEnabled();
});

test('suivi des missions : présentation projet, indicateurs et filtres cohérents', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await login(page, 'AGT-001', true);
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Suivi des missions', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Suivi des missions', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Rechercher une mission', exact: true })
    .fill(missionLabel);
  await expect(page.getByText('2 mission(s) affichée(s)', { exact: true })).toBeVisible();
  await expect(page.getByText('50 %', { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Suivi des missions par statut' })
      .getByRole('heading', { level: 2 }),
  ).toHaveCount(5);
  await page.screenshot({ path: test.info().outputPath('suivi-missions.png'), fullPage: true });
  await page.getByRole('combobox', { name: 'Priorité', exact: true }).selectOption('URGENT');
  await expect(page.getByText('1 mission(s) affichée(s)', { exact: true })).toBeVisible();
  await expect(page.getByText('0 %', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Prospection', exact: true }).click();
  await expect(page.getByText('0 mission(s) affichée(s)', { exact: true })).toBeVisible();
});

test('portefeuille web : crédits clients, garanties, cautions et carte du dossier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AGT-001', true);
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Suivi du portefeuille', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Suivi du portefeuille', exact: true }),
  ).toBeVisible();
  await page.getByRole('textbox', { name: 'Rechercher dans le portefeuille' }).fill(loanRef);
  await expect(page.getByText('1 dossier(s) affiché(s)', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '125 000,50 FCFA', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('suivi-portefeuille.png'), fullPage: true });
  await page.getByRole('link', { name: `Consulter le dossier ${loanRef}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/portfolio/${loanId}$`));
  await expect(
    page.getByRole('heading', { name: `Dossier de crédit ${loanRef}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Caution fictive E2E', { exact: true })).toBeVisible();
  await expect(page.getByText(/BIEN_FICTIF/)).toBeVisible();
  await page.getByRole('button', { name: 'Afficher la carte des garanties et cautions' }).click();
  await expect(page.getByRole('region', { name: 'Carte des garanties et cautions' })).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('credit-garanties-cautions.png'),
    fullPage: true,
  });
});

test('portefeuille mobile : accès direct au crédit et aux garanties liées', async ({ page }) => {
  await login(page, 'AGT-001');
  await page
    .getByRole('navigation', { name: 'Raccourcis terrain' })
    .getByRole('link', { name: 'Suivi du portefeuille', exact: true })
    .click();
  await page.getByPlaceholder('Client ou référence du crédit').fill(loanRef);
  await page.getByRole('link', { name: new RegExp(loanRef) }).click();
  await expect(
    page.getByRole('heading', { name: `Dossier de crédit ${loanRef}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Caution fictive E2E', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Voir ce lieu sur la carte' }).first(),
  ).toHaveAttribute('href', /openstreetmap/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: test.info().outputPath('portefeuille-mobile.png'),
    fullPage: true,
  });
});

test('garantie déclarée au bureau (web) : sans GPS, confirmée par le serveur, origine affichée', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, 'AGT-001', true);
  await page.goto(`${WEB}/portfolio/${loanId}`);
  await page.getByRole('button', { name: 'Ajouter une garantie' }).click();
  const form = page.getByRole('form', { name: 'Nouvelle garantie' });
  await form.getByLabel('Type de garantie').fill('NANTISSEMENT E2E');
  await form.getByLabel('Description du bien (facultatif)').fill('Machine fictive de recette');
  await form.getByLabel('Enregistrer l’emplacement du bien').check();
  await form.getByLabel('Adresse du lieu').fill('Atelier fictif, Akwa');
  // Au bureau : aucun relevé GPS proposé (il ferait croire à un relevé sur place).
  await expect(form.getByRole('button', { name: /Relever ma position/ })).toHaveCount(0);
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText(/Garantie enregistrée par le serveur/)).toBeVisible();
  const card = page.getByText(/NANTISSEMENT E2E/).locator('..');
  await expect(card).toContainText('Déclarée sur le terrain, non rapprochée du système bancaire');
  await expect(card).toContainText('Sans GPS');
  await page.screenshot({ path: test.info().outputPath('garantie-web.png'), fullPage: true });
});

test('caution déclarée sur le terrain hors connexion : en attente, puis confirmée au retour du réseau', async ({
  page,
  context,
}) => {
  await context.setGeolocation({ latitude: 4.06, longitude: 9.71, accuracy: 15 });
  await login(page, 'AGT-001');
  await page.goto(`/portfolio/${loanId}`);
  await expect(
    page.getByRole('heading', { name: `Dossier de crédit ${loanRef}`, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une caution' }).click();
  const form = page.getByRole('form', { name: 'Nouvelle caution' });
  await expect(form).toBeInViewport();
  await form.getByLabel('Nom de la caution').fill('Caution terrain E2E');
  await form.getByLabel('Téléphone (facultatif)').fill('+237 000 111 222');
  await form.getByLabel('Enregistrer un lieu de la caution').check();
  await form.getByLabel('Adresse du lieu').fill('Domicile fictif, Bonapriso');
  await form.getByRole('button', { name: 'Relever ma position actuelle (sur place)' }).click();
  await expect(form.getByText(/Position relevée/)).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('caution-mobile-saisie.png'),
    fullPage: true,
  });
  await context.setOffline(true);
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page).toHaveURL(/\/sync$/);
  const pendingList = page.getByRole('list', { name: 'Opérations non confirmées' });
  await expect(pendingList).toContainText('Nouvelle caution');
  await context.setOffline(false);
  await expect(page.getByText('Toutes vos opérations sont confirmées par le serveur.')).toBeVisible(
    {
      timeout: 30_000,
    },
  );
  await page.goto(`/portfolio/${loanId}`);
  const card = page.getByText('Caution terrain E2E', { exact: true }).locator('..');
  await expect(card).toContainText('Déclarée sur le terrain, non rapprochée du système bancaire');
  await expect(card).toContainText('Domicile : Domicile fictif, Bonapriso · 4.06000, 9.71000');
  await page.screenshot({ path: test.info().outputPath('caution-mobile.png'), fullPage: true });
});
