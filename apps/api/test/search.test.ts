// T10 — Recherche transversale (F-021, D-028) : catégories selon les permissions, périmètre
// d'agence et propriété objet par objet, cohérence avec les listes, audit sans le texte saisi.
import { SEARCH_MAX_PER_CATEGORY } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pathWithoutQuery } from '../src/lib/log-serializers.js';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let agt001: Session;
let ait: Session;
let ag01: string;
let ag02: string;
let ag01Name: string;

interface Category {
  category: string;
  total: number;
  items: { id: string; label: string; detail: string; agency: string }[];
}

async function search(session: Session, q: string): Promise<Map<string, Category>> {
  const res = await get(ctx.app, session, `/api/v1/search?q=${encodeURIComponent(q)}`);
  expect(res.statusCode, res.body).toBe(200);
  return new Map(res.json().categories.map((c: Category) => [c.category, c]));
}

beforeAll(async () => {
  ctx = await setupTestApp();
  const a1 = await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } });
  ag01 = a1.id;
  ag01Name = a1.name;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
  ait = await login(ctx.app, 'AIT-01');
});
afterAll(async () => teardown(ctx));

describe('T10 — recherche transversale', () => {
  it('catégories limitées aux permissions du profil', async () => {
    const m = await ctx.prisma.mission.findFirstOrThrow({ where: { agencyId: ag01 } });
    expect([...(await search(dg, m.reference)).keys()]).toEqual(['missions', 'actions']);
    expect([...(await search(sup01, m.reference)).keys()]).toEqual([
      'missions',
      'clients',
      'prospects',
      'locations',
      'actions',
    ]);
    // D-037 : IT dispose des consultations métier dans ses agences attribuées.
    expect((await get(ctx.app, ait, '/api/v1/search?q=MIS')).statusCode).toBe(200);
  });

  it('retrouve une mission et une action par leur référence', async () => {
    const m = await ctx.prisma.mission.findFirstOrThrow({ where: { agencyId: ag01 } });
    const hits = (await search(sup01, m.reference)).get('missions')!;
    expect(hits.items.map((i) => i.id)).toContain(m.id);
    expect(hits.items[0]!.agency).toBe(ag01Name);

    const a = await ctx.prisma.followUpAction.findFirstOrThrow({ where: { agencyId: ag01 } });
    expect((await search(sup01, a.reference)).get('actions')!.items.map((i) => i.id)).toEqual([
      a.id,
    ]);
  });

  it('aucun objet d’une autre agence, pas même dans le total', async () => {
    const m = await ctx.prisma.mission.findFirstOrThrow({ where: { agencyId: ag02 } });
    const a = await ctx.prisma.followUpAction.findFirstOrThrow({ where: { agencyId: ag02 } });
    const c = await ctx.prisma.clientReference.findFirstOrThrow({ where: { agencyId: ag02 } });
    expect((await search(sup01, m.reference)).get('missions')).toMatchObject({
      total: 0,
      items: [],
    });
    expect((await search(sup01, a.reference)).get('actions')).toMatchObject({
      total: 0,
      items: [],
    });
    expect((await search(sup01, c.sourceClientId)).get('clients')).toMatchObject({
      total: 0,
      items: [],
    });
    // La Direction (toutes agences) retrouve bien ces objets : ils existent.
    expect((await search(dg, m.reference)).get('missions')!.items.map((i) => i.id)).toContain(m.id);
  });

  it('tous les résultats d’un superviseur sont de son agence ; totaux identiques aux listes', async () => {
    const q = 'an';
    const r = await search(sup01, q);
    for (const cat of r.values()) {
      expect(cat.items.length).toBeLessThanOrEqual(SEARCH_MAX_PER_CATEGORY);
      for (const item of cat.items) expect(item.agency).toBe(ag01Name);
    }
    const lists: Record<string, string> = {
      missions: '/api/v1/missions',
      clients: '/api/v1/clients',
      prospects: '/api/v1/prospects',
      locations: '/api/v1/locations',
      actions: '/api/v1/actions',
    };
    for (const [category, url] of Object.entries(lists)) {
      const res = await get(ctx.app, sup01, `${url}?q=${q}&pageSize=1`);
      expect(res.statusCode, `${url} ${res.body}`).toBe(200);
      expect(r.get(category)!.total, category).toBe(res.json().total);
    }
    expect(r.get('locations')!.total).toBeGreaterThan(0);
  });

  it('un agent ne trouve que ses missions', async () => {
    const agent = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'AGT-001' } });
    const own = await ctx.prisma.mission.findFirstOrThrow({ where: { assignedToId: agent.id } });
    const other = await ctx.prisma.mission.findFirstOrThrow({
      where: {
        agencyId: agent.agencyId!,
        assignedToId: { not: agent.id },
        createdById: { not: agent.id },
      },
    });
    expect((await search(agt001, own.reference)).get('missions')!.items.map((i) => i.id)).toContain(
      own.id,
    );
    expect((await search(agt001, other.reference)).get('missions')!.total).toBe(0);
  });

  it('validation et authentification', async () => {
    expect((await get(ctx.app, sup01, '/api/v1/search?q=a')).statusCode).toBe(400);
    expect((await get(ctx.app, sup01, '/api/v1/search?q=%20%20')).statusCode).toBe(400);
    expect((await get(ctx.app, sup01, `/api/v1/search?q=${'x'.repeat(101)}`)).statusCode).toBe(400);
    expect((await get(ctx.app, null, '/api/v1/search?q=MIS')).statusCode).toBe(401);
  });

  it('la recherche est journalisée sans le texte saisi', async () => {
    const marker = 'Zyxwvut-recherche';
    await search(sup01, marker);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { employeeCode: 'SUP-01' } });
    const ev = await ctx.prisma.auditEvent.findFirstOrThrow({
      where: { actorId: user.id, action: 'SEARCH_PERFORMED' },
      orderBy: { sequence: 'desc' },
    });
    expect(ev.afterJson).toMatchObject({ missions: 0, clients: 0 });
    expect(JSON.stringify({ ...ev, sequence: String(ev.sequence) })).not.toContain(marker);
  });
});

describe('journaux techniques (règle 12)', () => {
  it('le texte recherché ne figure jamais dans l’URL journalisée', () => {
    expect(pathWithoutQuery('/api/v1/search?q=Ngono%20Marie')).toBe('/api/v1/search?[masqué]');
    expect(pathWithoutQuery('/api/v1/missions/abc')).toBe('/api/v1/missions/abc');
  });
});
