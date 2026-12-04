import { describe, expect, it } from 'vitest';
import {
  summarizeSupervisionCoverage,
  supervisionFormVersionForTargetCount,
} from './supervision-stops';

describe('Couverture de la grille Épargne mobile (D-046)', () => {
  it('distingue les clients contrôlés, absents et non visités', () => {
    expect(summarizeSupervisionCoverage(['CHECKED', 'ABSENT', null, null])).toEqual({
      clientsTargeted: 4,
      clientsChecked: 1,
      clientsAbsent: 1,
      clientsNotVisited: 2,
    });
  });

  it('renvoie des effectifs nuls si aucun client n’a été ciblé', () => {
    expect(summarizeSupervisionCoverage([])).toEqual({
      clientsTargeted: 0,
      clientsChecked: 0,
      clientsAbsent: 0,
      clientsNotVisited: 0,
    });
  });

  it('réserve la version 3 aux missions comportant des clients ciblés', () => {
    expect(supervisionFormVersionForTargetCount(0)).toBe(2);
    expect(supervisionFormVersionForTargetCount(1)).toBe(3);
    expect(() => supervisionFormVersionForTargetCount(-1)).toThrow(RangeError);
  });
});
