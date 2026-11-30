// Exports contrôlés (§4.32) : mentions obligatoires, périmètre identique aux listes, refus hors
// périmètre ou sans permission, neutralisation des formules, journalisation.
import { coveragePeriod, doualaDayKey } from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { csvCell } from '../src/lib/csv.js';
import { get, login, setupTestApp, teardown, type Session, type TestContext } from './helpers.js';

let ctx: TestContext;
let dg: Session;
let sup01: Session;
let agt001: Session;
let rec01: Session;
let ag01: string;
let ag02: string;

const text = (body: Buffer | string) => (typeof body === 'string' ? body : body.toString('utf8'));

beforeAll(async () => {
  ctx = await setupTestApp({ fresh: true });
  ag01 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-01' } })).id;
  ag02 = (await ctx.prisma.agency.findUniqueOrThrow({ where: { code: 'AG-02' } })).id;
  dg = await login(ctx.app, 'DG-01');
  sup01 = await login(ctx.app, 'SUP-01');
  agt001 = await login(ctx.app, 'AGT-001');
  rec01 = await login(ctx.app, 'REC-01');
});
afterAll(async () => teardown(ctx));

describe('Mentions et périmètre', () => {
  it('le planning porte les mentions obligatoires et ne contient que l’agence du superviseur', async () => {
    const res = await get(ctx.app, sup01, '/api/v1/exports/planning.csv');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="planning-/);
    expect(res.rawPayload.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const csv = text(res.rawPayload);
    for (const mention of [
      'Institution;CECAW FINANCE S.A.',
      'Périmètre;Agence Douala Akwa',
      'Période concernée;du ',
      'Date de production;',
      'Auteur de l’export;',
      'Source des chiffres;',
      'DÉMONSTRATION — DONNÉES FICTIVES',
    ])
      expect(csv).toContain(mention);
    expect(csv).toContain('(SUP-01)');
    const period = coveragePeriod(doualaDayKey(new Date()));
    const expected = await ctx.prisma.mission.count({
      where: {
        agencyId: ag01,
        scheduledStartAt: { gte: new Date(period.from), lt: new Date(period.to) },
      },
    });
    expect(Number(res.headers['x-export-rows'])).toBe(expected);
    const other = await ctx.prisma.agency.findUniqueOrThrow({ where: { id: ag02 } });
    expect(csv).not.toContain(other.name);
  });

  it('refuse une agence hors périmètre, un profil sans export et un export inconnu', async () => {
    expect(
      (await get(ctx.app, sup01, `/api/v1/exports/planning.csv?agencyId=${ag02}`)).statusCode,
    ).toBe(403);
    expect((await get(ctx.app, agt001, '/api/v1/exports/planning.csv')).statusCode).toBe(403);
    expect((await get(ctx.app, rec01, '/api/v1/exports/debtors.csv')).statusCode).toBe(403);
    expect((await get(ctx.app, null, '/api/v1/exports/planning.csv')).statusCode).toBe(401);
    expect((await get(ctx.app, dg, '/api/v1/exports/inconnu.csv')).statusCode).toBe(404);
    expect((await get(ctx.app, dg, '/api/v1/exports/planning.pdf')).statusCode).toBe(404);
  });
});

describe('Contenus', () => {
  it('actions échues : exactement les actions ouvertes dont l’échéance est dépassée', async () => {
    const res = await get(ctx.app, dg, '/api/v1/exports/overdue-actions.csv');
    expect(res.statusCode).toBe(200);
    const expected = await ctx.prisma.followUpAction.count({
      where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lt: new Date() } },
    });
    expect(Number(res.headers['x-export-rows'])).toBe(expected);
    expect(text(res.rawPayload)).toContain('Jours de retard');
  });

  it('résultats par agence : dix indicateurs, CSV et PDF', async () => {
    const csv = await get(ctx.app, dg, '/api/v1/exports/agency-results.csv');
    expect(csv.statusCode).toBe(200);
    expect(Number(csv.headers['x-export-rows'])).toBe(6);
    const body = text(csv.rawPayload);
    for (const code of ['K01', 'K06', 'K09', 'K10']) expect(body).toContain(code);
    expect(body).toContain('DONNÉES NON DISPONIBLES');
    const pdf = await get(ctx.app, dg, '/api/v1/exports/agency-results.pdf');
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('débiteurs sans action : la liste consultable de K08 (45 débiteurs)', async () => {
    const res = await get(ctx.app, dg, '/api/v1/exports/debtors.csv?coverage=WITHOUT_ACTION');
    expect(res.statusCode).toBe(200);
    expect(Number(res.headers['x-export-rows'])).toBe(45);
    expect(text(res.rawPayload)).toContain('Sans action');
  });

  it('chaque export est journalisé sans donnée personnelle', async () => {
    const events = await ctx.prisma.auditEvent.findMany({ where: { action: 'EXPORT_GENERATED' } });
    expect(events.length).toBeGreaterThanOrEqual(5);
    const kinds = events.map((e) => (e.afterJson as { kind: string }).kind);
    expect(kinds).toEqual(
      expect.arrayContaining(['planning', 'overdue-actions', 'agency-results', 'debtors']),
    );
  });
});

describe('Injection CSV', () => {
  it('neutralise les cellules interprétables comme des formules', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+33')).toBe("'+33");
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(42)).toBe('42');
  });
});
