// T10 — Recherche transversale (F-021, D-028) : barre de l'en-tête, résultats par catégorie,
// lien vers la fiche, aucun objet d'une autre agence.
import { expect, request, test } from '@playwright/test';

const password = process.env.DEMO_PASSWORD!;
const API = 'http://localhost:4000/api/v1';

async function loginAs(page: import('@playwright/test').Page, code: string) {
  await page.goto('/login');
  await page.getByLabel('Matricule ou adresse e-mail').fill(code);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Référence d'une mission de l'agence du compte donné (lue par l'API). */
async function missionReferenceOf(code: string) {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/auth/login`, { data: { identifier: code, password } });
  expect(login.ok()).toBe(true);
  const res = await ctx.get(`${API}/missions?pageSize=1`);
  expect(res.ok()).toBe(true);
  const ref = (await res.json()).items[0].reference as string;
  await ctx.dispose();
  return ref;
}

test('un superviseur retrouve une mission de son agence et l’ouvre', async ({ page }) => {
  const reference = await missionReferenceOf('SUP-01');
  await loginAs(page, 'SUP-01');
  const box = page.getByRole('searchbox', { name: 'Recherche transversale' });
  await box.fill(reference);
  await box.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=/);
  const missions = page.getByLabel('Missions', { exact: true });
  await expect(missions).toContainText(reference);
  await missions.getByRole('link', { name: new RegExp(reference) }).click();
  await expect(page).toHaveURL(/\/missions\/[0-9a-f-]{36}$/);
  await expect(page.getByText(reference).first()).toBeVisible();
});

test('une mission d’une autre agence n’apparaît pas', async ({ page }) => {
  const foreign = await missionReferenceOf('SUP-02');
  await loginAs(page, 'SUP-01');
  await page.goto(`/search?q=${encodeURIComponent(foreign)}`);
  await expect(
    page.getByText(`Aucun résultat dans votre périmètre pour « ${foreign} ».`),
  ).toBeVisible();
});
