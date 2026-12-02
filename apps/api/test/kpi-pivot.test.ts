// Tableau croisé des indicateurs (D-039 lot C, D-041) : chaque ligne égale le KPI filtré sur ce
// groupe, le total égale le KPI global (jamais une somme), K06–K08 non ventilables par agent,
// domaine ou type, périmètre d'agence appliqué, export CSV journalisé.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let ag01: string;
let ag02: string;

interface Cell {
  status: string;
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  explanation: string | null;
}
interface Pivot {
  dimension: string;
  period: { from: string; to: string };
  columns: { code: string }[];
  rows: { key: string; label: string; cells: Record<string, Cell> }[];
  total: { cells: Record<string, Cell> };
}

async function pivot(session: Session, query: string): Promise<Pivot> {
  const res = await get(ctx.app, session, `/api/v1/dashboard/kpis/pivot?${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}
async function kpis(session: Session, query = '') {
  const res = await get(ctx.app, session, `/api/v1/dashboard/kpis${query}`);
  expect(res.statusCode, res.body).toBe(200);
  return new Map<string, Cell>(res.json().items.map((k: Cell & { code: string }) => [k.code, k]));
}
const same = (a: Cell | undefined, b: Cell | undefined) =>
  expect({ ...a, explanation: null }).toEqual({
    status: b?.status,
    value: b?.value,
    numerator: b?.numerator,
    denominator: b?.denominator,
    explanation: null,
  });

beforeAll(async () => {
  ctx = await setupTestApp({ fresh: true });
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
});
afterAll(async () => teardown(ctx));

describe('Tableau croisé K01–K10 (D-041)', () => {
  it('par agence : chaque ligne égale le KPI de l’agence, le total égale le KPI global', async () => {
    const p = await pivot(dg, 'rows=agency');
    expect(p.columns.map((c) => c.code)).toEqual([
      'K01',
      'K02',
      'K03',
      'K04',
      'K05',
      'K06',
      'K07',
      'K08',
      'K09',
      'K10',
    ]);
    expect(p.rows.length).toBeGreaterThan(1);
    const q = `?from=${encodeURIComponent(p.period.from)}&to=${encodeURIComponent(p.period.to)}`;
    const all = await kpis(dg, q);
    for (const [code, k] of all) same(p.total.cells[code], k);
    // Jeu pédagogique (D-006) : 120 débiteurs distincts, 75 avec action.
    expect(p.total.cells.K06).toMatchObject({
      status: 'OK',
      value: 62.5,
      numerator: 75,
      denominator: 120,
    });
    const row = p.rows.find((r) => r.key === ag01)!;
    const one = await kpis(dg, `${q}&agencyId=${ag01}`);
    for (const [code, k] of one) same(row.cells[code], k);
  });

  it('par agent : K06–K08 « non ventilables », jamais un chiffre répété ; total inchangé', async () => {
    const p = await pivot(dg, 'rows=agent');
    expect(p.rows.length).toBeGreaterThan(0);
    for (const r of p.rows)
      for (const code of ['K06', 'K07', 'K08'])
        expect(r.cells[code]).toMatchObject({
          status: 'NON_VENTILABLE',
          value: null,
          numerator: null,
        });
    expect(p.total.cells.K06).toMatchObject({ status: 'OK', numerator: 75, denominator: 120 });
    const r = p.rows[0]!;
    const q = `?from=${encodeURIComponent(p.period.from)}&to=${encodeURIComponent(p.period.to)}`;
    const one = await kpis(dg, `${q}&agentId=${r.key}&codes=K01&codes=K10`);
    same(r.cells.K01, one.get('K01'));
    same(r.cells.K10, one.get('K10'));
  });

  it('par semaine : tranches jointives ; les missions prévues se répartissent exactement', async () => {
    const p = await pivot(dg, 'rows=week&codes=K01');
    expect(p.rows.length).toBeGreaterThanOrEqual(5);
    const sum = p.rows.reduce((s, r) => s + (r.cells.K01!.denominator ?? 0), 0);
    expect(sum).toBe(p.total.cells.K01!.denominator);
  });

  it('par domaine et par type : toutes les lignes, état non calculable plutôt que zéro', async () => {
    const d = await pivot(dg, 'rows=domain&codes=K01&codes=K04');
    expect(d.rows.length).toBeGreaterThan(1);
    for (const r of d.rows)
      for (const c of Object.values(r.cells))
        if (c.denominator === 0) expect(c).toMatchObject({ status: 'NON_CALCULABLE', value: null });
    const t = await pivot(dg, 'rows=missionType&codes=K01');
    expect(t.rows.length).toBeGreaterThan(1);
  });

  it('périmètre : un superviseur ne voit que ses agences ; agence hors périmètre refusée', async () => {
    const p = await pivot(sup01, 'rows=agency');
    expect(p.rows.map((r) => r.key)).toEqual([ag01]);
    const res = await get(
      ctx.app,
      sup01,
      `/api/v1/dashboard/kpis/pivot?rows=agency&agencyId=${ag02}`,
    );
    expect(res.statusCode).toBe(403);
    expect((await get(ctx.app, dg, '/api/v1/dashboard/kpis/pivot?rows=client')).statusCode).toBe(
      400,
    );
  });

  it('export CSV : mentions, lignes, total recalculé et journal d’audit', async () => {
    const before = await ctx.prisma.auditEvent.count({ where: { action: 'EXPORT_GENERATED' } });
    const res = await get(ctx.app, dg, '/api/v1/exports/kpi-pivot.csv?rows=agent');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.rawPayload.toString('utf8');
    expect(body).toContain('Tableau croisé des indicateurs');
    expect(body).toContain('Total (recalculé)');
    expect(body).toContain('Non ventilable');
    expect(Number(res.headers['x-export-rows'])).toBeGreaterThan(0);
    expect(await ctx.prisma.auditEvent.count({ where: { action: 'EXPORT_GENERATED' } })).toBe(
      before + 1,
    );
  });
});
