// Enums métier de CECAW 360. Source unique de vérité : réutilisés par l'API, le web,
// le mobile et contrôlés contre le schéma Prisma (règle 14 du CLAUDE.md).

/** Construit un objet de valeurs à partir d'une liste figée. */
function enumOf<const T extends readonly string[]>(values: T) {
  return Object.freeze(Object.fromEntries(values.map((v) => [v, v]))) as {
    readonly [K in T[number]]: K;
  };
}

export const APP_MODES = ['DEMO', 'PRODUCTION'] as const;
export type AppMode = (typeof APP_MODES)[number];

// §5.1 — Profils
export const ROLE_CODES = [
  'AGENT_TERRAIN',
  'SUPERVISEUR',
  'CHEF_AGENCE',
  'RESPONSABLE_REGIONAL',
  'RECOUVREMENT',
  'CONTROLE_AUDIT',
  'DIRECTION_GENERALE',
  'ADMIN_FONCTIONNEL',
  'ADMIN_IT',
] as const;
export type RoleCode = (typeof ROLE_CODES)[number];
export const RoleCode = enumOf(ROLE_CODES);

export const ROLE_LABELS: Record<RoleCode, string> = {
  AGENT_TERRAIN: 'Agent terrain',
  SUPERVISEUR: 'Superviseur',
  CHEF_AGENCE: "Chef d'agence",
  RESPONSABLE_REGIONAL: 'Responsable régional',
  RECOUVREMENT: 'Recouvrement',
  CONTROLE_AUDIT: 'Contrôle et audit',
  DIRECTION_GENERALE: 'Direction générale',
  ADMIN_FONCTIONNEL: 'Administrateur fonctionnel',
  ADMIN_IT: 'Administrateur IT',
};

// §1.4 — Domaines métiers
export const MISSION_DOMAINS = [
  'PROSPECTION',
  'CREDIT',
  'RECOVERY',
  'GUARANTEE',
  'MOBILE_SAVINGS',
  'CONTROL',
] as const;
export type MissionDomain = (typeof MISSION_DOMAINS)[number];
export const MissionDomain = enumOf(MISSION_DOMAINS);

// §4.4 — Statuts de mission (transitions : workflows/mission.ts, D-003)
export const MISSION_STATUSES = [
  'DRAFT',
  'PLANNED',
  'DECLARED',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'REPORT_SUBMITTED',
  'CLOSED',
  'POSTPONED',
  'CANCELLED',
] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];
export const MissionStatus = enumOf(MISSION_STATUSES);

export const MISSION_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type MissionPriority = (typeof MISSION_PRIORITIES)[number];

export const MISSION_TARGET_TYPES = [
  'PROSPECT',
  'CLIENT',
  'LOAN',
  'GUARANTEE',
  'GUARANTOR',
  'LOCATION',
  'AGENT',
  'MISSION',
] as const;
export type MissionTargetType = (typeof MISSION_TARGET_TYPES)[number];

// D-004 — Trois dimensions indépendantes du rapport
export const REPORT_STATUSES = ['DRAFT', 'SUBMITTED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_REVIEW_STATUSES = [
  'NOT_REVIEWED',
  'REVIEWED',
  'COUNTER_VERIFIED',
  'REQUIRES_REVIEW',
] as const;
export type ReportReviewStatus = (typeof REPORT_REVIEW_STATUSES)[number];

// §4.12 — Cohérence GPS et temporelle (jamais de qualification de fraude)
export const GPS_COHERENCE_STATUSES = [
  'ON_SITE_COHERENT',
  'OFF_SITE_REVIEW',
  'LATE_REPORT',
  'GPS_UNAVAILABLE',
  'GPS_INACCURATE',
  'REFERENCE_UNVERIFIED',
  'REQUIRES_REVIEW',
] as const;
export type GpsCoherenceStatus = (typeof GPS_COHERENCE_STATUSES)[number];

export const REPORT_VERSION_KINDS = ['INITIAL', 'ADDENDUM'] as const;
export type ReportVersionKind = (typeof REPORT_VERSION_KINDS)[number];

// §3.4
export const PROSPECT_STATUSES = [
  'NEW',
  'CONTACTED',
  'HOT',
  'WARM',
  'COLD',
  'CONVERTED',
  'CLOSED',
] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const SOURCE_SYSTEMS = ['CLOUDBANK', 'AUXOBANK', 'CECAW360'] as const;
export type SourceSystem = (typeof SOURCE_SYSTEMS)[number];

export const CROSS_REFERENCE_MATCH_STATUSES = ['PROPOSED', 'VALIDATED', 'REJECTED'] as const;
export type CrossReferenceMatchStatus = (typeof CROSS_REFERENCE_MATCH_STATUSES)[number];

// §3.6
export const LOCATION_OWNER_TYPES = ['PROSPECT', 'CLIENT', 'GUARANTEE', 'GUARANTOR'] as const;
export type LocationOwnerType = (typeof LOCATION_OWNER_TYPES)[number];

export const LOCATION_TYPES = [
  'HOME',
  'BUSINESS',
  'GUARANTEE',
  'GUARANTOR_HOME',
  'VISIT_SITE',
  'OTHER',
] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const LOCATION_VERIFICATION_STATUSES = [
  'DECLARED',
  'VISITED',
  'VERIFIED',
  'DISPUTED',
  'OBSOLETE',
] as const;
export type LocationVerificationStatus = (typeof LOCATION_VERIFICATION_STATUSES)[number];

// §3.9
export const EVIDENCE_TYPES = ['PHOTO', 'DOCUMENT', 'OTHER'] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

// §3.10 / §4.19
export const COUNTER_VERIFICATION_STATUSES = ['DRAFT', 'SUBMITTED'] as const;
export type CounterVerificationStatus = (typeof COUNTER_VERIFICATION_STATUSES)[number];

export const DISCREPANCY_KINDS = [
  'CONCORDANT',
  'DIVERGENT',
  'NON_VERIFIABLE',
  'INCOMPLET',
] as const;
export type DiscrepancyKind = (typeof DISCREPANCY_KINDS)[number];

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type Severity = (typeof SEVERITIES)[number];

// §4.20
export const ACTION_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'COMPLETED',
  'VERIFIED',
  'CLOSED',
  'OVERDUE',
] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

// §4.23 / D-002
export const PROMISE_STATUSES = [
  'RECORDED',
  'DUE',
  'PENDING_VERIFICATION',
  'HONORED',
  'PARTIALLY_HONORED',
  'NOT_HONORED',
  'DISPUTED',
] as const;
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];

/** Résultats de vérification stockés (D-002). Les autres statuts sont déduits des dates. */
export const PROMISE_VERIFICATION_OUTCOMES = [
  'HONORED',
  'PARTIALLY_HONORED',
  'NOT_HONORED',
  'DISPUTED',
] as const;
export type PromiseVerificationOutcome = (typeof PROMISE_VERIFICATION_OUTCOMES)[number];

// §3.12
export const IMPORT_STATUSES = ['PREVIEWED', 'RUNNING', 'COMPLETED', 'FAILED'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const TOUR_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type TourStatus = (typeof TOUR_STATUSES)[number];

// §4.13 — États de synchronisation (PWA)
export const SYNC_STATES = [
  'LOCAL_SAVED',
  'PENDING_SYNC',
  'SYNCING',
  'SYNCED',
  'SYNC_ERROR',
  'CONFLICT',
] as const;
export type SyncState = (typeof SYNC_STATES)[number];
