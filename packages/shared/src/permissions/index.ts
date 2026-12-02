// Permissions CECAW 360 — format `resource:action:scope` (§3.3, §5.2).
//
// Règle non négociable n°1 : un rôle ne donne JAMAIS accès à toutes les agences.
// - Les ressources « partitionnées par agence » n'admettent que les portées OWN et AGENCY.
//   AGENCY signifie : les agences listées dans UserAgencyScope de l'utilisateur, rien de plus.
//   OWN signifie : les objets affectés à l'utilisateur ou créés par lui, DANS son périmètre d'agence.
// - La portée GLOBAL n'existe que pour les référentiels de configuration non rattachés
//   à une agence (formulaires, types de mission, seuils, rôles).
import type { RoleCode } from '../enums/index';

export const PERMISSION_SCOPES = ['OWN', 'AGENCY', 'GLOBAL'] as const;
export type PermissionScope = (typeof PERMISSION_SCOPES)[number];

/** Ressources dont chaque objet appartient à une agence. */
export const AGENCY_PARTITIONED_RESOURCES = [
  'agency',
  'zone',
  'user',
  'client',
  'prospect',
  'location',
  'loan',
  'debtor',
  'guarantee',
  'mission',
  'tour',
  'visit',
  'report',
  'evidence',
  'verification',
  'action',
  'promise',
  'dashboard',
  'export',
  'audit',
  'import',
  // D-042 : positions ponctuelles des agents (dernière position, parcours reconstitué).
  'field_position',
] as const;

/** Référentiels de configuration, non rattachés à une agence. */
export const GLOBAL_RESOURCES = ['form', 'mission_type', 'threshold', 'role', 'project'] as const;

export type AgencyResource = (typeof AGENCY_PARTITIONED_RESOURCES)[number];
export type GlobalResource = (typeof GLOBAL_RESOURCES)[number];
export type PermissionResource = AgencyResource | GlobalResource;

export const PERMISSION_ACTIONS = [
  'read',
  'create',
  'update',
  'manage',
  'assign',
  'postpone',
  'cancel',
  'create_spontaneous',
  'start',
  'submit',
  'addendum',
  'review',
  'verify',
  'execute',
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export type PermissionCode =
  | 'agency:manage:GLOBAL' // Création uniquement, D-044 ; ne donne jamais une lecture globale.
  | `${AgencyResource}:${PermissionAction}:${'OWN' | 'AGENCY'}`
  | `${GlobalResource}:${PermissionAction}:GLOBAL`;

export interface ParsedPermission {
  resource: PermissionResource;
  action: PermissionAction;
  scope: PermissionScope;
}

export function parsePermission(code: PermissionCode): ParsedPermission {
  const [resource, action, scope] = code.split(':') as [
    PermissionResource,
    PermissionAction,
    PermissionScope,
  ];
  return { resource, action, scope };
}

export function isAgencyResource(resource: string): resource is AgencyResource {
  return (AGENCY_PARTITIONED_RESOURCES as readonly string[]).includes(resource);
}

// --- Matrice des droits (§5.2) -------------------------------------------------------------

const AGENT_TERRAIN: PermissionCode[] = [
  'agency:read:OWN',
  'zone:read:AGENCY',
  'mission:read:OWN',
  'mission:create_spontaneous:OWN',
  'mission:start:OWN',
  'visit:create:OWN',
  'visit:read:OWN',
  'report:create:OWN',
  'report:read:OWN',
  'report:submit:OWN',
  'report:addendum:OWN',
  'evidence:create:OWN',
  'evidence:read:OWN',
  'client:read:AGENCY',
  'loan:read:AGENCY',
  'guarantee:read:AGENCY',
  // D-041 : garanties et cautions déclarées sur le terrain, dans l'agence du crédit.
  'guarantee:create:AGENCY',
  'prospect:create:OWN',
  'prospect:read:OWN',
  'prospect:update:OWN',
  'location:create:AGENCY',
  'location:read:AGENCY',
  'location:update:OWN',
  'action:create:OWN',
  'action:read:OWN',
  'action:update:OWN',
  'promise:create:OWN',
  'promise:read:OWN',
];

/** Lecture du périmètre d'agence, commune à l'encadrement. */
const AGENCY_READ: PermissionCode[] = [
  'agency:read:AGENCY',
  'zone:read:AGENCY',
  'user:read:AGENCY',
  'client:read:AGENCY',
  'prospect:read:AGENCY',
  'location:read:AGENCY',
  'loan:read:AGENCY',
  'debtor:read:AGENCY',
  'guarantee:read:AGENCY',
  'mission:read:AGENCY',
  'tour:read:AGENCY',
  'visit:read:AGENCY',
  'report:read:AGENCY',
  'evidence:read:AGENCY',
  'verification:read:AGENCY',
  'action:read:AGENCY',
  'promise:read:AGENCY',
  'dashboard:read:AGENCY',
];

const SUPERVISEUR: PermissionCode[] = [
  ...AGENCY_READ,
  'mission:create:AGENCY',
  'mission:update:AGENCY',
  'mission:assign:AGENCY',
  'mission:postpone:AGENCY',
  'mission:cancel:AGENCY',
  'tour:create:AGENCY',
  'tour:update:AGENCY',
  'report:review:AGENCY',
  'verification:create:AGENCY',
  // D-022 : le contrôleur exécute la contre-visite sur la PWA (jamais un agent terrain).
  'verification:execute:AGENCY',
  'verification:review:AGENCY',
  'visit:create:OWN',
  'evidence:create:OWN',
  'action:create:AGENCY',
  'action:update:AGENCY',
  'action:verify:AGENCY',
  'export:create:AGENCY',
  'guarantee:create:AGENCY',
  'field_position:read:AGENCY',
];

const CHEF_AGENCE: PermissionCode[] = [...SUPERVISEUR, 'location:update:AGENCY'];

const RESPONSABLE_REGIONAL: PermissionCode[] = [
  ...AGENCY_READ,
  'mission:create:AGENCY',
  'mission:assign:AGENCY',
  'verification:create:AGENCY',
  'verification:execute:AGENCY',
  'verification:review:AGENCY',
  'visit:create:OWN',
  'evidence:create:OWN',
  'report:review:AGENCY',
  'action:create:AGENCY',
  'action:update:AGENCY',
  'export:create:AGENCY',
];

const RECOUVREMENT: PermissionCode[] = [
  'agency:read:OWN',
  'zone:read:AGENCY',
  // D-026 : le chargé de recouvrement suit le portefeuille d'impayés de son agence.
  'debtor:read:AGENCY',
  'loan:read:AGENCY',
  'client:read:AGENCY',
  'mission:read:OWN',
  'mission:create:AGENCY',
  'mission:create_spontaneous:OWN',
  'mission:start:OWN',
  'visit:create:OWN',
  'visit:read:OWN',
  'report:create:OWN',
  'report:read:OWN',
  'report:submit:OWN',
  'report:addendum:OWN',
  'evidence:create:OWN',
  'evidence:read:OWN',
  'location:read:AGENCY',
  'location:create:OWN',
  'action:create:OWN',
  'action:read:OWN',
  'action:update:OWN',
  'promise:create:OWN',
  'promise:read:AGENCY',
  // D-002 : vérification par un tiers, jamais par l'auteur de la promesse (contrôlé par la policy).
  'promise:verify:AGENCY',
  'dashboard:read:AGENCY',
];

const CONTROLE_AUDIT: PermissionCode[] = [
  ...AGENCY_READ,
  'audit:read:AGENCY',
  // D-029 : consultation des imports et de leurs rejets (périmètre d'agence).
  'import:read:AGENCY',
  'verification:create:AGENCY',
  'verification:execute:AGENCY',
  'verification:review:AGENCY',
  'visit:create:OWN',
  'evidence:create:OWN',
  'report:review:AGENCY',
  'promise:verify:AGENCY',
  'export:create:AGENCY',
];

const DIRECTION_GENERALE: PermissionCode[] = [
  'agency:read:AGENCY',
  'zone:read:AGENCY',
  'dashboard:read:AGENCY',
  'mission:read:AGENCY',
  'report:read:AGENCY',
  'action:read:AGENCY',
  'promise:read:AGENCY',
  'debtor:read:AGENCY',
  'export:create:AGENCY',
  'field_position:read:AGENCY',
];

const ADMIN_FONCTIONNEL: PermissionCode[] = [
  'project:read:GLOBAL',
  'project:manage:GLOBAL',
  'agency:read:AGENCY',
  'agency:manage:AGENCY',
  'zone:read:AGENCY',
  'zone:manage:AGENCY',
  'user:read:AGENCY',
  'form:read:GLOBAL',
  'form:manage:GLOBAL',
  'mission_type:read:GLOBAL',
  'mission_type:manage:GLOBAL',
  'threshold:read:GLOBAL',
  'threshold:manage:GLOBAL',
  'role:read:GLOBAL',
  // D-029 : consultation des imports et de leurs rejets (périmètre d'agence).
  'import:read:AGENCY',
];

/** Droits indispensables pour conserver l’accès à l’administration IT. */
export const ADMIN_IT_REQUIRED_PERMISSIONS: readonly PermissionCode[] = [
  'agency:read:AGENCY',
  'user:read:AGENCY',
  'user:manage:AGENCY',
  'role:read:GLOBAL',
  'role:manage:GLOBAL',
];

// D-037 : accès transversal de formation et assistance, dans les agences attribuées.
const adminBase: PermissionCode[] = [
  ...AGENT_TERRAIN,
  ...SUPERVISEUR,
  ...CHEF_AGENCE,
  ...RESPONSABLE_REGIONAL,
  ...RECOUVREMENT,
  ...CONTROLE_AUDIT,
  ...DIRECTION_GENERALE,
  ...ADMIN_FONCTIONNEL,
  ...ADMIN_IT_REQUIRED_PERMISSIONS,
  'agency:manage:GLOBAL',
  'import:execute:AGENCY',
  'audit:read:AGENCY',
];
const ADMIN_IT: PermissionCode[] = [
  ...new Set(
    adminBase.flatMap((code): PermissionCode[] =>
      code.endsWith(':OWN') ? [code, `${code.slice(0, -3)}AGENCY` as PermissionCode] : [code],
    ),
  ),
];

export const ROLE_PERMISSIONS: Readonly<Record<RoleCode, readonly PermissionCode[]>> =
  Object.freeze({
    AGENT_TERRAIN,
    SUPERVISEUR,
    CHEF_AGENCE,
    RESPONSABLE_REGIONAL,
    RECOUVREMENT,
    CONTROLE_AUDIT,
    DIRECTION_GENERALE,
    ADMIN_FONCTIONNEL,
    ADMIN_IT,
  });

/** Union dédupliquée des permissions de plusieurs rôles. */
export function permissionsForRoles(roles: readonly RoleCode[]): PermissionCode[] {
  return [...new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r]))];
}

/** Toutes les permissions distinctes de la matrice (pour le seed de la table Permission). */
export function allPermissionCodes(): PermissionCode[] {
  return [...new Set(Object.values(ROLE_PERMISSIONS).flat())].sort();
}

/**
 * Meilleure portée détenue pour (resource, action), ou null.
 * AGENCY couvre OWN. La portée seule ne suffit pas : l'API doit ensuite vérifier
 * l'objet contre le périmètre d'agence de l'utilisateur (policy).
 */
export function grantedScope(
  permissions: readonly string[],
  resource: PermissionResource,
  action: PermissionAction,
): PermissionScope | null {
  const prefix = `${resource}:${action}:`;
  const scopes = permissions.filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
  if (scopes.includes('GLOBAL')) return 'GLOBAL';
  if (scopes.includes('AGENCY')) return 'AGENCY';
  if (scopes.includes('OWN')) return 'OWN';
  return null;
}
