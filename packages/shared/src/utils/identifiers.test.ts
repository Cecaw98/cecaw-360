import { describe, expect, it } from 'vitest';
import { formatAgencyCode, formatEmployeeCode } from './identifiers';

describe('codes générés', () => {
  it('conserve le préfixe et le remplissage des codes agence', () => {
    expect(formatAgencyCode(7n)).toBe('AG-07');
    expect(formatAgencyCode(100n)).toBe('AG-100');
  });

  it('attribue un matricule global à largeur minimale de six chiffres', () => {
    expect(formatEmployeeCode(1n)).toBe('EMP-000001');
    expect(formatEmployeeCode(1000000n)).toBe('EMP-1000000');
  });
});
