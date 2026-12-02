import { describe, expect, it } from 'vitest';
import { KPI_CODES } from './index';
import { kpiBreakableBy, kpiPivotQuerySchema, pivotPeriods } from './pivot';

// 03/11/2026 00:00 à Douala = 02/11/2026 23:00 UTC ; fenêtre de 30 jours jusqu'au 03/12 exclu.
const FROM = '2026-11-02T23:00:00.000Z';
const TO = '2026-12-02T23:00:00.000Z';

describe('pivotPeriods', () => {
  it('semaines du lundi, jointives, couvrant exactement la fenêtre (heure de Douala)', () => {
    const weeks = pivotPeriods(FROM, TO, 'week');
    expect(weeks[0]).toMatchObject({ key: '2026-11-03', from: FROM });
    // 03/11/2026 est un mardi : la première semaine s'arrête au dimanche 08/11.
    expect(weeks[0]!.label).toBe('Semaine du 03/11 au 08/11');
    expect(weeks[1]).toMatchObject({ key: '2026-11-09', label: 'Semaine du 09/11 au 15/11' });
    expect(weeks.at(-1)!.to).toBe(TO);
    for (let i = 1; i < weeks.length; i++) expect(weeks[i]!.from).toBe(weeks[i - 1]!.to);
    expect(weeks).toHaveLength(5);
  });

  it('mois civils tronqués aux bornes, avec la tranche couverte', () => {
    const months = pivotPeriods(FROM, TO, 'month');
    expect(months.map((m) => m.label)).toEqual([
      'novembre 2026 (03/11 – 30/11)',
      'décembre 2026 (01/12 – 02/12)',
    ]);
    expect(months[1]!.from).toBe('2026-11-30T23:00:00.000Z');
    expect(months[1]!.to).toBe(TO);
  });

  it('un mois complet n’affiche pas de tranche ; passage d’année', () => {
    const m = pivotPeriods('2026-11-30T23:00:00.000Z', '2027-01-31T23:00:00.000Z', 'month');
    expect(m.map((x) => x.label)).toEqual(['décembre 2026', 'janvier 2027']);
  });

  it('fenêtre vide : aucune période', () => {
    expect(pivotPeriods(TO, TO, 'week')).toEqual([]);
  });
});

describe('kpiBreakableBy (D-041)', () => {
  it('K06 à K08 ne se répartissent ni par agent, ni par domaine, ni par type de mission', () => {
    for (const dim of ['agent', 'domain', 'missionType'] as const)
      for (const code of ['K06', 'K07', 'K08'] as const)
        expect(kpiBreakableBy(code, dim)).toBe(false);
  });
  it('tous les indicateurs se répartissent par agence et par période', () => {
    for (const dim of ['agency', 'week', 'month'] as const)
      for (const code of KPI_CODES) expect(kpiBreakableBy(code, dim)).toBe(true);
  });
  it('les indicateurs des missions se répartissent par agent', () => {
    for (const code of ['K01', 'K02', 'K03', 'K04', 'K05', 'K09', 'K10'] as const)
      expect(kpiBreakableBy(code, 'agent')).toBe(true);
  });
});

describe('kpiPivotQuerySchema', () => {
  it('exige une dimension connue et garde les filtres des KPI', () => {
    expect(kpiPivotQuerySchema.safeParse({}).success).toBe(false);
    expect(kpiPivotQuerySchema.safeParse({ rows: 'client' }).success).toBe(false);
    const q = kpiPivotQuerySchema.parse({ rows: 'agency', codes: 'K01' });
    expect(q.codes).toEqual(['K01']);
  });
});
