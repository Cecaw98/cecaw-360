// Constantes et paramètres métier de CECAW 360.

export const INSTITUTION_NAME = 'CECAW FINANCE S.A.';
export const PRODUCT_NAME = 'CECAW 360';
export const MODULE_NAME = 'Module 01 — Suivi et pilotage des activités terrain';

/** Dates stockées en UTC, affichées dans ce fuseau (règle 10). */
export const DISPLAY_TIME_ZONE = 'Africa/Douala';
export const DISPLAY_LOCALE = 'fr-FR';

export const API_PREFIX = '/api/v1';

/**
 * Seuils métier configurables (§4.12, D-005). Les valeurs par défaut sont des
 * valeurs de DÉMONSTRATION, non homologuées par CECAW : elles doivent être affichées comme telles.
 */
export interface ThresholdDefinition {
  code: ThresholdCode;
  label: string;
  unit: 'minutes' | 'mètres' | 'jours';
  defaultValue: number;
  provisional: true;
  decision: string;
  min: number;
  max: number;
  category: string;
}

export const THRESHOLD_CODES = [
  'MAX_GPS_DISTANCE_METERS',
  'MAX_GPS_ACCURACY_METERS',
  'MAX_REPORT_DELAY_MINUTES',
  'REPORT_SUBMISSION_DEADLINE_MINUTES',
  'PROMISE_DUE_SOON_DAYS',
  'DUPLICATE_WINDOW_DAYS',
  'DEFAULT_ACTION_DUE_DAYS',
  'FIELD_POSITION_STALE_MINUTES',
  'DEFAULT_ANALYSIS_PERIOD_DAYS',
  'FIELD_POSITION_LOOKBACK_DAYS',
] as const;
export type ThresholdCode = (typeof THRESHOLD_CODES)[number];

export const THRESHOLDS: Readonly<Record<ThresholdCode, ThresholdDefinition>> = Object.freeze({
  MAX_GPS_DISTANCE_METERS: {
    code: 'MAX_GPS_DISTANCE_METERS',
    label: 'Distance maximale entre le téléphone et le lieu de référence',
    unit: 'mètres',
    defaultValue: 150,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'À fixer à l’étape 3 (D-005)',
  },
  MAX_GPS_ACCURACY_METERS: {
    code: 'MAX_GPS_ACCURACY_METERS',
    label: 'Précision GPS maximale acceptée',
    unit: 'mètres',
    defaultValue: 50,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'À fixer à l’étape 3 (D-005)',
  },
  MAX_REPORT_DELAY_MINUTES: {
    code: 'MAX_REPORT_DELAY_MINUTES',
    label: 'Délai maximal entre la fin de visite et la saisie du rapport',
    unit: 'minutes',
    defaultValue: 60,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-005',
  },
  REPORT_SUBMISSION_DEADLINE_MINUTES: {
    code: 'REPORT_SUBMISSION_DEADLINE_MINUTES',
    label: 'Délai maximal entre la fin de visite et la réception du rapport par le serveur',
    unit: 'minutes',
    defaultValue: 1440,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-005',
  },
  PROMISE_DUE_SOON_DAYS: {
    code: 'PROMISE_DUE_SOON_DAYS',
    label: 'Nombre de jours avant l’échéance d’une promesse déclenchant l’alerte',
    unit: 'jours',
    defaultValue: 3,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-002',
  },
  DUPLICATE_WINDOW_DAYS: {
    code: 'DUPLICATE_WINDOW_DAYS',
    label: 'Fenêtre de détection des missions redondantes sur une même cible',
    unit: 'jours',
    defaultValue: 3,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-010',
  },
  DEFAULT_ACTION_DUE_DAYS: {
    code: 'DEFAULT_ACTION_DUE_DAYS',
    label: 'Échéance par défaut d’une action issue d’un rapport sans date indiquée',
    unit: 'jours',
    defaultValue: 7,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-025',
  },
  FIELD_POSITION_STALE_MINUTES: {
    code: 'FIELD_POSITION_STALE_MINUTES',
    label:
      'Ancienneté au-delà de laquelle la dernière position connue d’un agent est signalée comme ancienne',
    unit: 'minutes',
    defaultValue: 240,
    min: 1,
    max: 1_000_000,
    category: 'Règles terrain',
    provisional: true,
    decision: 'D-042',
  },
  DEFAULT_ANALYSIS_PERIOD_DAYS: {
    code: 'DEFAULT_ANALYSIS_PERIOD_DAYS',
    label: 'Période d’analyse proposée par défaut pour les indicateurs et le recouvrement',
    unit: 'jours',
    defaultValue: 30,
    min: 1,
    max: 366,
    category: 'Pilotage',
    provisional: true,
    decision: 'D-043',
  },
  FIELD_POSITION_LOOKBACK_DAYS: {
    code: 'FIELD_POSITION_LOOKBACK_DAYS',
    label: 'Fenêtre de recherche par défaut des dernières positions terrain',
    unit: 'jours',
    defaultValue: 7,
    min: 1,
    max: 31,
    category: 'Carte terrain',
    provisional: true,
    decision: 'D-043',
  },
});

export const PROVISIONAL_THRESHOLD_NOTICE = 'Valeur provisoire, non homologuée par CECAW.';

/** Repères de démonstration uniquement, en attente d'une validation métier. */
export const DEMO_SUPERVISION_OBJECTIVE_REFERENCES = {
  monthly: 8,
  annual: 96,
  isoWeekdays: [2, 4],
} as const;

/** Libellés affichés pour les KPI non calculables (règle 8). */
export const KPI_STATUS_LABELS = {
  OK: 'Calculé',
  NON_CALCULABLE: 'NON CALCULABLE',
  DONNEES_NON_DISPONIBLES: 'DONNÉES NON DISPONIBLES',
} as const;

export const DEMO_BANNER_TEXT = 'DÉMONSTRATION — DONNÉES FICTIVES';
