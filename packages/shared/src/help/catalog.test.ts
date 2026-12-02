import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROLE_PERMISSIONS, allPermissionCodes } from '../permissions/index';
import {
  HELP_ARTICLES,
  canReadHelp,
  visibleHelpArticles,
  resolveHelpArticle,
  searchHelpArticles,
  relatedHelpArticles,
} from './catalog';
const all = allPermissionCodes();
const agent = ROLE_PERMISSIONS.AGENT_TERRAIN;
describe('aide contextuelle', () => {
  it('privilégie les routes de création et de suivi avant les fiches à identifiant', () => {
    expect(resolveHelpArticle('/missions/kanban', 'web', all, true).id).toBe('mission-board');
    expect(resolveHelpArticle('/missions/new', 'web', all, true).id).toBe('mission-new');
    expect(resolveHelpArticle('/prospects/new', 'web', agent, true).id).toBe('prospect-new');
    expect(resolveHelpArticle('/prospects/fiche-test/', 'web', agent, true).id).toBe(
      'prospect-detail',
    );
    expect(
      resolveHelpArticle('/portfolio/credit-test?onglet=cautions#lieux', 'web', agent, true).id,
    ).toBe('portfolio-detail');
  });
  it('cherche sans dépendre des accents et ne propose pas une rubrique interdite', () => {
    expect(searchHelpArticles('credit', 'web', agent, true).some((a) => a.id === 'portfolio')).toBe(
      true,
    );
    expect(
      searchHelpArticles('itineraire', 'web', all, true).some((a) => a.id === 'field-map'),
    ).toBe(true);
    expect(
      searchHelpArticles('itineraire', 'web', agent, true).some((a) => a.id === 'field-map'),
    ).toBe(false);
    const ids = visibleHelpArticles('web', agent, true).map((a) => a.id);
    for (const id of ['admin', 'roles', 'settings', 'agencies', 'users', 'field-map'])
      expect(ids).not.toContain(id);
  });
  it('respecte les permissions combinées et la portée globale dédiée aux agences', () => {
    const portfolio = HELP_ARTICLES.find((a) => a.id === 'portfolio')!;
    expect(canReadHelp(portfolio, 'web', ['client:read:AGENCY'], true)).toBe(false);
    const agencies = HELP_ARTICLES.find((a) => a.id === 'agencies')!;
    expect(canReadHelp(agencies, 'web', ['role:read:GLOBAL', 'agency:manage:AGENCY'], true)).toBe(
      false,
    );
    expect(canReadHelp(agencies, 'web', ['role:read:GLOBAL', 'agency:manage:GLOBAL'], true)).toBe(
      true,
    );
  });
  it('sépare la connexion, le catalogue authentifié et les guides mobiles', () => {
    expect(visibleHelpArticles('web', [], false).map((a) => a.id)).toEqual(['login']);
    expect(resolveHelpArticle('/admin/roles', 'web', [], false).id).toBe('general');
    expect(resolveHelpArticle('/sync', 'mobile', agent, true).id).toBe('sync');
    expect(visibleHelpArticles('mobile', all, true).some((a) => a.id === 'settings')).toBe(false);
  });
  it('ne produit que des liens internes existants et des références de guide valides', () => {
    const ids = HELP_ARTICLES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const article of HELP_ARTICLES) {
      expect(article.steps.length).toBeGreaterThan(0);
      expect(article.notes.length).toBeGreaterThan(0);
      for (const id of article.related) expect(ids).toContain(id);
      for (const href of Object.values(article.href)) {
        if (href) {
          expect(href.startsWith('/')).toBe(true);
          expect(href.startsWith('//')).toBe(false);
          expect(href.includes(':')).toBe(false);
        }
      }
    }
    const current = resolveHelpArticle('/clients/test', 'web', agent, true);
    const links = relatedHelpArticles(current, 'web', agent, true);
    expect(links.some((a) => a.id === 'portfolio')).toBe(true);
    expect(new Set(links.map((a) => a.href.web)).size).toBe(links.length);
    expect(links.every((a) => canReadHelp(a, 'web', agent, true))).toBe(true);
  });
  it('couvre toutes les pages web et routes mobiles livrées', () => {
    const base = fileURLToPath(new URL('../../../../apps/web/src/app', import.meta.url));
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.name === 'page.tsx') pages.push(file);
      }
    };
    walk(base);
    for (const file of pages) {
      const route =
        '/' +
        relative(base, file)
          .replace(/\\/g, '/')
          .split('/')
          .slice(0, -1)
          .filter((p) => !p.startsWith('('))
          .map((p) => (p.startsWith('[') ? 'fiche-test' : p))
          .join('/');
      expect(resolveHelpArticle(route, 'web', all, route !== '/login').id, route).not.toBe(
        'general',
      );
    }
    const source = readFileSync(
      new URL('../../../../apps/mobile/src/app/app.tsx', import.meta.url),
      'utf8',
    );
    for (const [, path] of source.matchAll(/path="([^"]+)"/g)) {
      if (path === '*') continue;
      const route = path!.replace(/:[^/]+/g, 'fiche-test');
      expect(resolveHelpArticle(route, 'mobile', all, route !== '/login').id, route).not.toBe(
        'general',
      );
    }
  });
});
