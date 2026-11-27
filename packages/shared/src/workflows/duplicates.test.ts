import { describe, expect, it } from 'vitest';
import { isPotentialDuplicate } from './duplicates';

const base = {
  targetType: 'CLIENT',
  targetId: 'c1',
  scheduledStartAt: new Date('2026-12-10T09:00:00Z'),
};

describe('Missions redondantes (D-010)', () => {
  it('signale une mission sur la même cible dans la fenêtre', () => {
    expect(
      isPotentialDuplicate(
        base,
        { ...base, scheduledStartAt: new Date('2026-12-12T15:00:00Z'), status: 'ASSIGNED' },
        3,
      ),
    ).toBe(true);
  });

  it('ignore une autre cible, une mission hors fenêtre ou annulée', () => {
    expect(isPotentialDuplicate(base, { ...base, targetId: 'c2', status: 'ASSIGNED' }, 3)).toBe(
      false,
    );
    expect(
      isPotentialDuplicate(
        base,
        { ...base, scheduledStartAt: new Date('2026-12-14T09:00:01Z'), status: 'ASSIGNED' },
        3,
      ),
    ).toBe(false);
    expect(isPotentialDuplicate(base, { ...base, status: 'CANCELLED' }, 3)).toBe(false);
  });

  it('compte une mission déjà réalisée (deux passages chez le même débiteur)', () => {
    expect(isPotentialDuplicate(base, { ...base, status: 'CLOSED' }, 3)).toBe(true);
  });
});
