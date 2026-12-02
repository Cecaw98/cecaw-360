import { describe, expect, it } from 'vitest';
import { ROLE_CODES } from '../enums/index';
import {
  GLOBAL_RESOURCES,
  PERMISSION_ACTIONS,
  ROLE_PERMISSIONS,
  allPermissionCodes,
  grantedScope,
  isAgencyResource,
  parsePermission,
} from './index';

describe('Matrice des permissions (§5.2)', () => {
  it('définit des permissions pour chaque profil', () => {
    for (const role of ROLE_CODES) {
      expect(ROLE_PERMISSIONS[role].length).toBeGreaterThan(0);
    }
  });

  it("n'accorde jamais de portée GLOBAL sur une ressource rattachée à une agence (règle 1)", () => {
    for (const code of allPermissionCodes()) {
      if (code === 'agency:manage:GLOBAL') continue; // Création d’une agence sans objet préalable, D-044.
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

  it('accorde à IT toutes les habilitations des autres profils, avec portée agence pour les opérations terrain', () => {
    const it = ROLE_PERMISSIONS.ADMIN_IT;
    for (const role of ROLE_CODES)
      for (const code of ROLE_PERMISSIONS[role]) expect(it).toContain(code);
    expect(grantedScope(it, 'report', 'create')).toBe('AGENCY');
    expect(grantedScope(it, 'prospect', 'create')).toBe('AGENCY');
    expect(grantedScope(it, 'threshold', 'manage')).toBe('GLOBAL');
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
