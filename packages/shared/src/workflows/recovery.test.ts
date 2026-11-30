import { describe, expect, it } from 'vitest';
import {
  checkPromiseVerification,
  compareDecimal,
  computeCoverage,
  coveragePeriod,
  promiseStatus,
  rate,
} from './recovery';

describe('Statut d’une promesse (D-002)', () => {
  const today = '2026-12-17';
  it('déduit enregistrée / échéance proche / à vérifier des dates, en jours de Douala', () => {
    const p = (promisedDate: string) => ({ promisedDate, verificationOutcome: null });
    expect(promiseStatus(p('2026-12-25'), today, 3)).toBe('RECORDED');
    expect(promiseStatus(p('2026-12-20'), today, 3)).toBe('DUE');
    expect(promiseStatus(p('2026-12-17'), today, 3)).toBe('DUE');
    expect(promiseStatus(p('2026-12-16'), today, 3)).toBe('PENDING_VERIFICATION');
  });

  it('n’est honorée que par une vérification enregistrée, jamais par la déclaration', () => {
    expect(
      promiseStatus({ promisedDate: '2026-12-01', verificationOutcome: 'HONORED' }, today, 3),
    ).toBe('HONORED');
    expect(promiseStatus({ promisedDate: '2026-12-01', verificationOutcome: null }, today, 3)).toBe(
      'PENDING_VERIFICATION',
    );
  });

  it('contrôle la cohérence entre le résultat et le montant constaté (sans flottant)', () => {
    expect(compareDecimal('75000', '75000.00')).toBe(0);
    expect(compareDecimal('100000', '99999.99')).toBe(1);
    expect(compareDecimal('9', '10')).toBe(-1);
    expect(checkPromiseVerification('75000', '75000', 'HONORED')).toBeNull();
    expect(checkPromiseVerification('75000', '50000', 'HONORED')).not.toBeNull();
    expect(checkPromiseVerification('75000', '50000', 'PARTIALLY_HONORED')).toBeNull();
    expect(checkPromiseVerification('75000', '0', 'PARTIALLY_HONORED')).not.toBeNull();
    expect(checkPromiseVerification('75000', '0', 'NOT_HONORED')).toBeNull();
    expect(checkPromiseVerification('75000', '5000', 'NOT_HONORED')).not.toBeNull();
    expect(checkPromiseVerification('75000', '0', 'DISPUTED')).toBeNull();
  });
});

describe('Couverture des débiteurs (D-019, règle 6)', () => {
  it('reproduit le jeu pédagogique en distinct : 62,5 % / 40 % / 45', () => {
    const P = new Set(Array.from({ length: 120 }, (_, i) => `d${i}`));
    // 48 contactés, 27 tentatives seules ; doublons et débiteurs hors snapshot ignorés.
    const contacted = new Set(Array.from({ length: 48 }, (_, i) => `d${i}`));
    const attempted = new Set([...Array.from({ length: 75 }, (_, i) => `d${i}`), 'hors-snapshot']);
    const c = computeCoverage({
      population: P,
      attempted,
      contacted: new Set([...contacted, 'x']),
    });
    expect(c).toMatchObject({
      state: 'OK',
      population: 120,
      withAction: 75,
      contacted: 48,
      attemptOnly: 27,
      withoutAction: 45,
    });
    expect(c.coverageRate.value).toBe(62.5);
    expect(c.contactRate.value).toBe(40);
  });

  it('un contact effectif sans tentative déclarée compte dans A et dans C', () => {
    const c = computeCoverage({
      population: new Set(['a']),
      attempted: new Set(),
      contacted: new Set(['a']),
    });
    expect(c.withAction).toBe(1);
    expect(c.contacted).toBe(1);
  });

  it('source absente : DONNÉES NON DISPONIBLES ; population vide : NON CALCULABLE (règle 8)', () => {
    const none = computeCoverage({ population: null, attempted: new Set(), contacted: new Set() });
    expect(none.state).toBe('DONNEES_NON_DISPONIBLES');
    expect(none.coverageRate.value).toBeNull();
    const empty = computeCoverage({
      population: new Set(),
      attempted: new Set(),
      contacted: new Set(),
    });
    expect(empty.state).toBe('NON_CALCULABLE');
    expect(empty.coverageRate).toMatchObject({ state: 'NON_CALCULABLE', value: null });
    expect(rate(0, 0).value).toBeNull();
    expect(rate(1, 3).value).toBe(33.3);
  });

  it('période par défaut : les 30 jours se terminant à la fin du jour de référence (Douala)', () => {
    const p = coveragePeriod('2026-12-17');
    expect(p.to).toBe('2026-12-17T23:00:00.000Z');
    expect(p.from).toBe('2026-11-17T23:00:00.000Z');
  });
});
