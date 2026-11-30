// Comparaison des constats d'une contre-vérification (§4.19, D-022, D-024).
// Règle unique, utilisée par l'API au moment de la soumission et par les tests.
// - Le constat initial n'est jamais modifié : la comparaison est un calcul, stocké à part.
// - Aucune qualification des personnes : un écart est un fait à examiner, pas une faute.
// - La gravité n'est jamais déduite : le superviseur la fixe (D-022).
import type { DiscrepancyKind, Severity } from '../enums/index';
import {
  type FormDefinition,
  type FormField,
  type FormPayload,
  NON_COMPARABLE_FIELDS,
  isFieldVisible,
} from '../forms/index';

/** Types de champ comparés automatiquement. Le texte libre est affiché côte à côte, sans verdict. */
const STRUCTURED = new Set(['select', 'multiselect', 'boolean', 'number', 'decimal', 'date']);

/** Valeur exprimant explicitement « je n'ai pas pu vérifier ». */
const UNKNOWN_VALUES = new Set(['UNKNOWN']);

export const GPS_FIELD_CODE = '__gps_presence';
export const PLACE_FIELD_CODE = 'placeMatches';

export const DISCREPANCY_KIND_LABELS: Record<DiscrepancyKind, string> = {
  CONCORDANT: 'Concordant',
  DIVERGENT: 'Divergent',
  NON_VERIFIABLE: 'Non vérifiable',
  INCOMPLET: 'Constat initial incomplet',
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  LOW: 'Faible',
  MEDIUM: 'Moyenne',
  HIGH: 'Élevée',
};

export const CONCLUSION_LABELS: Record<string, string> = {
  CONFIRMED: 'Constat initial confirmé',
  PARTIALLY_CONFIRMED: 'Constat initial partiellement confirmé',
  NOT_CONFIRMED: 'Constat initial non confirmé',
  NOT_VERIFIABLE: 'Vérification impossible',
};

export type Presence = 'ON_SITE' | 'OFF_SITE' | 'UNKNOWN';

/** Présence sur le lieu de référence d'après la distance calculée (null = non calculable). */
export function presenceOf(distanceMeters: number | null, maxDistanceMeters: number): Presence {
  if (distanceMeters === null) return 'UNKNOWN';
  return distanceMeters <= maxDistanceMeters ? 'ON_SITE' : 'OFF_SITE';
}

const PRESENCE_LABELS: Record<Presence, string> = {
  ON_SITE: 'Position sur le lieu de référence',
  OFF_SITE: 'Position éloignée du lieu de référence',
  UNKNOWN: 'Position non déterminable',
};

export interface ComparisonRow {
  fieldCode: string;
  label: string;
  section: string;
  /** false : texte libre ou champ sans objet dans l'un des constats, affiché sans verdict. */
  comparable: boolean;
  kind: DiscrepancyKind | null;
  originalValue: unknown;
  verifiedValue: unknown;
  originalDisplay: string;
  verifiedDisplay: string;
}

export interface ComparisonResult {
  rows: ComparisonRow[];
  counts: Record<DiscrepancyKind, number>;
  /** DIVERGENT dès qu'un écart existe ; CONCORDANT si tout ce qui a pu être comparé concorde. */
  overall: 'CONCORDANT' | 'DIVERGENT' | 'NON_VERIFIABLE';
}

export function formatFieldValue(field: Pick<FormField, 'type' | 'options'>, value: unknown) {
  if (value === undefined || value === null || value === '') return '—';
  if (Array.isArray(value)) {
    if (value.length === 0) return '—';
    return value
      .map((v) => field.options?.find((o) => o.value === v)?.label ?? String(v))
      .join(', ');
  }
  if (field.type === 'boolean') return value === true ? 'Oui' : 'Non';
  if (field.type === 'select')
    return field.options?.find((o) => o.value === value)?.label ?? String(value);
  if (field.type === 'decimal') return `${Number(value).toLocaleString('fr-FR')} FCFA`;
  if (field.type === 'date' && typeof value === 'string')
    return value.split('-').reverse().join('/');
  return String(value);
}

function isEmpty(v: unknown) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

function isUnknown(v: unknown) {
  return isEmpty(v) || (typeof v === 'string' && UNKNOWN_VALUES.has(v));
}

/** Forme canonique pour l'égalité (montants : chaînes décimales, sans passer par un flottant). */
function canonical(field: FormField, v: unknown): string {
  if (field.type === 'decimal' && typeof v === 'string') {
    const [int = '0', dec = ''] = v.trim().split('.');
    const i = int.replace(/^0+(?=\d)/, '');
    const d = dec.replace(/0+$/, '');
    return d ? `${i}.${d}` : i;
  }
  if (Array.isArray(v)) return JSON.stringify([...v].map(String).sort());
  return JSON.stringify(v);
}

function kindOf(field: FormField, original: unknown, verified: unknown): DiscrepancyKind {
  if (isUnknown(verified)) return 'NON_VERIFIABLE';
  if (isUnknown(original)) return 'INCOMPLET';
  return canonical(field, original) === canonical(field, verified) ? 'CONCORDANT' : 'DIVERGENT';
}

export interface CompareInput {
  /** Formulaire du rapport contrôlé (version figée de ce rapport). */
  controlled: FormDefinition;
  original: FormPayload;
  verified: FormPayload;
  /** Présence sur le lieu d'après chaque visite (distance au lieu de référence). */
  originalPresence: Presence;
  verifiedPresence: Presence;
}

export function compareFindings(input: CompareInput): ComparisonResult {
  const rows: ComparisonRow[] = [];

  rows.push({
    fieldCode: GPS_FIELD_CODE,
    label: 'Présence sur le lieu (GPS ponctuel)',
    section: 'Lieu',
    comparable: true,
    kind:
      input.verifiedPresence === 'UNKNOWN'
        ? 'NON_VERIFIABLE'
        : input.originalPresence === 'UNKNOWN'
          ? 'INCOMPLET'
          : input.originalPresence === input.verifiedPresence
            ? 'CONCORDANT'
            : 'DIVERGENT',
    originalValue: input.originalPresence,
    verifiedValue: input.verifiedPresence,
    originalDisplay: PRESENCE_LABELS[input.originalPresence],
    verifiedDisplay: PRESENCE_LABELS[input.verifiedPresence],
  });

  // Déclaration du contrôleur sur le lieu : « Non » est un écart, « Non vérifiable » n'en est pas un.
  const place = input.verified[PLACE_FIELD_CODE];
  rows.push({
    fieldCode: PLACE_FIELD_CODE,
    label: 'Lieu visité conforme au lieu déclaré',
    section: 'Lieu',
    comparable: true,
    kind: place === 'YES' ? 'CONCORDANT' : place === 'NO' ? 'DIVERGENT' : 'NON_VERIFIABLE',
    originalValue: null,
    verifiedValue: place ?? null,
    originalDisplay: 'Lieu déclaré dans le rapport initial',
    verifiedDisplay: place === 'YES' ? 'Oui' : place === 'NO' ? 'Non' : 'Non vérifiable',
  });

  for (const field of input.controlled.fields) {
    if (NON_COMPARABLE_FIELDS.includes(field.code)) continue;
    const shownOriginal = isFieldVisible(field, input.original);
    const shownVerified = isFieldVisible(field, input.verified);
    if (!shownOriginal && !shownVerified) continue;
    const o = shownOriginal ? (input.original[field.code] ?? null) : null;
    const v = shownVerified ? (input.verified[field.code] ?? null) : null;
    // Champ conditionnel affiché d'un seul côté : l'écart est porté par le champ qui le conditionne.
    const comparable = STRUCTURED.has(field.type) && shownOriginal && shownVerified;
    rows.push({
      fieldCode: field.code,
      label: field.label,
      section: field.section,
      comparable,
      kind: comparable ? kindOf(field, o, v) : null,
      originalValue: o,
      verifiedValue: v,
      originalDisplay: shownOriginal ? formatFieldValue(field, o) : 'Sans objet',
      verifiedDisplay: shownVerified ? formatFieldValue(field, v) : 'Sans objet',
    });
  }

  const counts: Record<DiscrepancyKind, number> = {
    CONCORDANT: 0,
    DIVERGENT: 0,
    NON_VERIFIABLE: 0,
    INCOMPLET: 0,
  };
  for (const r of rows) if (r.kind) counts[r.kind] += 1;
  const overall =
    counts.DIVERGENT > 0 ? 'DIVERGENT' : counts.CONCORDANT > 0 ? 'CONCORDANT' : 'NON_VERIFIABLE';
  return { rows, counts, overall };
}

/** Un écart à qualifier : tout ce qui n'est pas concordant parmi les lignes comparées. */
export function needsQualification(kind: DiscrepancyKind | null): boolean {
  return kind === 'DIVERGENT' || kind === 'INCOMPLET' || kind === 'NON_VERIFIABLE';
}
