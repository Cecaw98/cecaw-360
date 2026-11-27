import { describe, expect, it } from 'vitest';
import { ROLE_CODES } from '../enums/index.js';
import {
  GLOBAL_RESOURCES,
  PERMISSION_ACTIONS,
  ROLE_PERMISSIONS,
  allPermissionCodes,
  grantedScope,
  isAgencyResource,
  parsePermission,
} from './index.js';

describe('Matrice des permissions (§5.2)', () => {
  it('définit des permissions pour chaque profil', () => {
    for (const role of ROLE_CODES) {
      expect(ROLE_PERMISSIONS[role].length).toBeGreaterThan(0);
    }
  });

  it("n'accorde jamais de portée GLOBAL sur une ressource rattachée à une agence (règle 1)", () => {
    for (const code of allPermissionCodes()) {
      const { resource, scope } = parsePermission(code);
      if (isAgencyResource(resource)) {
        expect(scope, code).not.toBe('GLOBAL');
      } else {
        expect(GLOBAL_RESOURCES as readonly string[]).toContain(resource);
        expect(scope, code).toBe('GLOBAL');
      }
    }
  });

  it("n'utilise que des actions connues", () => {
    for (const code of allPermissionCodes()) {
      expect(PERMISSION_ACTIONS as readonly string[]).toContain(parsePermission(code).action);
    }
  });

  it("interdit toute écriture de rapport à l'administrateur IT", () => {
    const reportPerms = ROLE_PERMISSIONS.ADMIN_IT.filter((p) => p.startsWith('report:'));
    expect(reportPerms).toEqual([]);
  });

  it("ne permet pas à l'agent terrain de lire hors de ses propres objets", () => {
    const perms = ROLE_PERMISSIONS.AGENT_TERRAIN;
    expect(grantedScope(perms, 'mission', 'read')).toBe('OWN');
    expect(grantedScope(perms, 'report', 'read')).toBe('OWN');
    expect(grantedScope(perms, 'report', 'review')).toBeNull();
    expect(grantedScope(perms, 'verification', 'create')).toBeNull();
    expect(grantedScope(perms, 'dashboard', 'read')).toBeNull();
  });

  it('ne permet pas à la Direction de modifier des missions', () => {
    const perms = ROLE_PERMISSIONS.DIRECTION_GENERALE;
    expect(grantedScope(perms, 'mission', 'read')).toBe('AGENCY');
    expect(grantedScope(perms, 'mission', 'create')).toBeNull();
    expect(grantedScope(perms, 'mission', 'update')).toBeNull();
  });

  it('retient la portée la plus large détenue', () => {
    expect(grantedScope(['mission:read:OWN', 'mission:read:AGENCY'], 'mission', 'read')).toBe(
      'AGENCY',
    );
  });
});
