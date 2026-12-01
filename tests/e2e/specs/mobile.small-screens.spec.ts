// Petites résolutions Android (§7 étape 5, points 16 et 17) : aucun débordement horizontal et des
// cibles tactiles utilisables sur les écrans principaux de la PWA, jusqu'à 320 px de large.
import { type Page, expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';
/** Hauteur minimale d'une cible tactile (recommandation courante : 44–48 px ; tolérance à 40). */
const MIN_TARGET = 40;

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
];

/** Mission du jour affectée à AGT-001, pour ouvrir un formulaire de visite. */
async function prepareMission() {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/auth/login`, { data: { identifier: 'SUP-01', password } });
  const csrf = (await login.json()).csrfToken as string;
  const get = async (p: string) => (await ctx.get(`${API}${p}`)).json();
  const types = await get('/mission-types');
  const agents = await get('/users?role=AGENT_TERRAIN&pageSize=100');
  const agent = agents.items.find((a: { employeeCode: string }) => a.employeeCode === 'AGT-001');
  const clients = await get('/clients?pageSize=1');
  const now = Date.now();
  const res = await ctx.post(`${API}/missions`, {
    headers: { 'x-csrf-token': csrf, 'idempotency-key': crypto.randomUUID() },
    data: {
      missionTypeId: types.items.find((t: { code: string }) => t.code === 'RECOVERY_VISIT').id,
      title: `Petit écran ${now}`,
      agencyId: agent.agencyId,
      targetType: 'CLIENT',
      targetId: clients.items[0].id,
      assignedToId: agent.id,
      scheduledStartAt: new Date(now - 10 * 60_000).toISOString(),
      scheduledEndAt: new Date(now + 60 * 60_000).toISOString(),
    },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).id as string;
  await ctx.dispose();
  return id;
}

async function checkLayout(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `${label} : débordement horizontal (${scroll} > ${client})`).toBeLessThanOrEqual(
    client + 1,
  );
  // Cibles tactiles : boutons et liens de navigation visibles.
  const small = await page.evaluate((min) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(
      'button, nav a, input[type="radio"] + *, select, input:not([type="radio"]):not([type="checkbox"])',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Champ masqué à dessein (ex. photo) : c'est son libellé visible qui sert de cible.
      if (el.classList.contains('sr-only')) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (r.height < min)
        out.push(
          `${el.tagName} « ${(el.textContent ?? '').trim().slice(0, 30)} » ${Math.round(r.height)} px`,
        );
    }
    return out;
  }, MIN_TARGET);
  expect(small, `${label} : cibles tactiles trop petites`).toEqual([]);
}

for (const viewport of VIEWPORTS) {
  test(`PWA lisible et utilisable en ${viewport.width} × ${viewport.height}`, async ({
    browser,
  }) => {
    const missionId = await prepareMission();
    const ctx = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: 'fr-FR',
      timezoneId: 'Africa/Douala',
      permissions: ['geolocation'],
      geolocation: { latitude: 4.0483, longitude: 9.7043, accuracy: 12 },
      baseURL: 'http://localhost:3001',
    });
    const page = await ctx.newPage();
    page.on('dialog', (d) => void d.accept());
    await page.goto('/login');
    await checkLayout(page, 'Connexion');
    await page.getByLabel('Matricule ou adresse e-mail').fill('AGT-001');
    await page.getByLabel('Mot de passe').fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await checkLayout(page, 'Aujourd’hui');

    for (const [path, label] of [
      ['/missions', 'Missions'],
      ['/actions', 'Actions'],
      ['/prospects/new', 'Nouveau prospect'],
      ['/sync', 'Synchronisation'],
      [`/missions/${missionId}`, 'Fiche mission'],
    ] as const) {
      await page.goto(path);
      await checkLayout(page, label);
    }
    await page.getByRole('button', { name: 'Démarrer la visite' }).click();
    await expect(page.getByLabel(/Résultat de la visite/)).toBeVisible();
    await checkLayout(page, 'Formulaire de visite');
    await ctx.close();
  });
}
