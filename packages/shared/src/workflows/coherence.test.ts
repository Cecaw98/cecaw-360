import { describe, expect, it } from 'vitest';
import { evaluateCoherence, haversineMeters } from './coherence';

const ref = { latitude: 4.0483, longitude: 9.7043, verified: true };
const at = (iso: string) => new Date(iso);
const base = {
  reference: ref,
  captures: [{ latitude: 4.0484, longitude: 9.7044, accuracyMeters: 12 }],
  visitStartedAtDevice: at('2026-12-17T08:00:00Z'),
  visitEndedAtDevice: at('2026-12-17T08:40:00Z'),
  recordedAtDevice: at('2026-12-17T08:50:00Z'),
  receivedAtServer: at('2026-12-17T08:51:00Z'),
  thresholds: { maxDistanceMeters: 150, maxAccuracyMeters: 50, maxReportDelayMinutes: 60 },
};

describe('Haversine', () => {
  it('calcule une distance connue (≈ 111 km pour 1° de latitude)', () => {
    expect(
      haversineMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 }),
    ).toBeCloseTo(111_195, -2);
  });
});

describe('Cohérence GPS et temporelle (§4.12, D-015)', () => {
  it('ON_SITE_COHERENT : sur place, précis, saisi rapidement', () => {
    const r = evaluateCoherence(base);
    expect(r.status).toBe('ON_SITE_COHERENT');
    expect(r.distanceMeters).toBeLessThan(150);
    expect(r.reportDelayMinutes).toBe(10);
  });

  it('GPS_UNAVAILABLE : aucune capture', () => {
    expect(evaluateCoherence({ ...base, captures: [] }).status).toBe('GPS_UNAVAILABLE');
  });

  it('GPS_INACCURATE (T03) : précision au-delà du seuil, distance non calculée', () => {
    const r = evaluateCoherence({
      ...base,
      captures: [{ ...base.captures[0]!, accuracyMeters: 180 }],
    });
    expect(r.status).toBe('GPS_INACCURATE');
    expect(r.distanceMeters).toBeNull();
  });

  it('retient la meilleure précision parmi les captures', () => {
    const r = evaluateCoherence({
      ...base,
      captures: [
        { ...base.captures[0]!, accuracyMeters: 180 },
        { ...base.captures[0]!, accuracyMeters: 20 },
      ],
    });
    expect(r.status).toBe('ON_SITE_COHERENT');
    expect(r.bestAccuracyMeters).toBe(20);
  });

  it('REFERENCE_UNVERIFIED : lieu de référence non vérifié ou absent', () => {
    expect(evaluateCoherence({ ...base, reference: { ...ref, verified: false } }).status).toBe(
      'REFERENCE_UNVERIFIED',
    );
    expect(evaluateCoherence({ ...base, reference: null }).status).toBe('REFERENCE_UNVERIFIED');
  });

  it('OFF_SITE_REVIEW : hors lieu, avec explication sans qualification de fraude', () => {
    const r = evaluateCoherence({
      ...base,
      captures: [{ latitude: 4.06, longitude: 9.72, accuracyMeters: 10 }],
    });
    expect(r.status).toBe('OFF_SITE_REVIEW');
    expect(r.explanations.join(' ')).toMatch(/ce n’est pas un constat de fraude/);
  });

  it('LATE_REPORT : saisie au-delà du délai', () => {
    const r = evaluateCoherence({
      ...base,
      recordedAtDevice: at('2026-12-17T10:25:00Z'),
      receivedAtServer: at('2026-12-17T12:10:00Z'),
    });
    expect(r.status).toBe('LATE_REPORT');
    expect(r.reportDelayMinutes).toBe(105);
  });

  it('REQUIRES_REVIEW : horloge du terminal dans le futur', () => {
    const r = evaluateCoherence({ ...base, recordedAtDevice: at('2026-12-17T09:30:00Z') });
    expect(r.status).toBe('REQUIRES_REVIEW');
  });

  it('ne qualifie jamais de fraude', () => {
    for (const captures of [[], [{ latitude: 5, longitude: 10, accuracyMeters: 5 }]]) {
      const text = evaluateCoherence({ ...base, captures }).explanations.join(' ');
      expect(text).not.toMatch(/fraudeur|frauduleu/i);
    }
  });
});
