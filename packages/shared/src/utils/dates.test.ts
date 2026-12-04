import { describe, expect, it } from 'vitest';
import {
  doualaDayKey,
  doualaLocalToIso,
  doualaMonthPeriod,
  doualaTime,
  formatDateTimeDouala,
} from './dates';

describe('Dates Africa/Douala', () => {
  it('convertit une saisie locale en UTC (UTC+1)', () => {
    expect(doualaLocalToIso('2026-12-17', '08:30')).toBe('2026-12-17T07:30:00.000Z');
  });

  it('regroupe par jour local : 23:30 UTC appartient au lendemain à Douala', () => {
    expect(doualaDayKey('2026-12-16T23:30:00Z')).toBe('2026-12-17');
  });

  it('construit une période de mois civil complète en heure de Douala', () => {
    expect(doualaMonthPeriod('2024-02')).toEqual({
      from: '2024-01-31T23:00:00.000Z',
      to: '2024-02-29T23:00:00.000Z',
    });
    expect(doualaMonthPeriod('2024-12')).toEqual({
      from: '2024-11-30T23:00:00.000Z',
      to: '2024-12-31T23:00:00.000Z',
    });
    expect(() => doualaMonthPeriod('2024-13')).toThrow('Le mois doit être au format AAAA-MM.');
  });

  it('affiche l’heure locale', () => {
    expect(doualaTime('2026-12-17T07:30:00Z')).toBe('08:30');
    expect(formatDateTimeDouala('2026-12-17T07:30:00Z')).toBe('17/12/2026 08:30');
  });
});
