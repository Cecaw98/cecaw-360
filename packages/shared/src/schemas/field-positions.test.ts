import { describe, expect, it } from 'vitest';
import { haversineMeters } from '../workflows/coherence';
import { type FieldPoint, buildItinerary, itineraryQuerySchema } from './field-positions';

const point = (source: FieldPoint['source'], at: string, lat: number, lon: number): FieldPoint => ({
  source,
  latitude: lat,
  longitude: lon,
  accuracyMeters: 10,
  recordedAtDevice: at,
  receivedAtServer: null,
  missionId: '00000000-0000-4000-8000-000000000001',
  missionReference: 'MIS-TEST',
  deviceId: null,
});

describe('buildItinerary (D-042)', () => {
  it('ordonne par heure du terminal et relie les relevés à vol d’oiseau', () => {
    const b = point('VISIT_CHECK_IN', '2026-12-02T10:00:00Z', 4.06, 9.71);
    const a = point('VISIT_CHECK_IN', '2026-12-02T08:00:00Z', 4.05, 9.7);
    const a2 = point('VISIT_CHECK_OUT', '2026-12-02T08:30:00Z', 4.0501, 9.7);
    const it = buildItinerary([b, a2, a]);
    expect(it.points.map((p) => p.recordedAtDevice)).toEqual([
      '2026-12-02T08:00:00Z',
      '2026-12-02T08:30:00Z',
      '2026-12-02T10:00:00Z',
    ]);
    expect(it.points.map((p) => p.order)).toEqual([1, 2, 3]);
    expect(it.points[0]!.legMeters).toBeNull();
    expect(it.points[2]!.legMeters).toBe(Math.round(haversineMeters(a2, b)));
    expect(it.straightLineMeters).toBe(
      (it.points[1]!.legMeters ?? 0) + (it.points[2]!.legMeters ?? 0),
    );
  });

  it('à heure égale, le début de visite précède la photo puis la fin', () => {
    const at = '2026-12-02T09:00:00Z';
    const it = buildItinerary([
      point('VISIT_CHECK_OUT', at, 4, 9),
      point('EVIDENCE_PHOTO', at, 4, 9),
      point('VISIT_CHECK_IN', at, 4, 9),
    ]);
    expect(it.points.map((p) => p.source)).toEqual([
      'VISIT_CHECK_IN',
      'VISIT_CHECK_OUT',
      'EVIDENCE_PHOTO',
    ]);
  });

  it('aucun relevé : parcours vide, distance nulle', () => {
    expect(buildItinerary([])).toEqual({ points: [], straightLineMeters: 0 });
  });
});

describe('itineraryQuerySchema', () => {
  const agentId = '00000000-0000-4000-8000-000000000002';
  it('refuse une période inversée ou de plus de 31 jours', () => {
    expect(
      itineraryQuerySchema.safeParse({
        agentId,
        from: '2026-12-02T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
      }).success,
    ).toBe(false);
    expect(
      itineraryQuerySchema.safeParse({
        agentId,
        from: '2026-10-01T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
      }).success,
    ).toBe(false);
    expect(
      itineraryQuerySchema.safeParse({
        agentId,
        from: '2026-12-01T00:00:00Z',
        to: '2026-12-02T00:00:00Z',
      }).success,
    ).toBe(true);
  });
});
