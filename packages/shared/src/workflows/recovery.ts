// Recouvrement : promesses de paiement et couverture des débiteurs (§4.21–4.23, D-002, D-006,
// D-019, D-026). Règles uniques, utilisées par l'API, le web, le seed et les tests.
// - Une promesse n'est JAMAIS un paiement : sans vérification par un tiers, « À VÉRIFIER ».
// - Débiteurs comptés en DISTINCT sur un seul snapshot ; une tentative compte dans A, pas dans C.
// - Source absente => DONNÉES NON DISPONIBLES ; dénominateur nul => NON CALCULABLE (règle 8).
import type { PromiseStatus, PromiseVerificationOutcome } from '../enums/index';
import { DOUALA_UTC_OFFSET } from '../utils/dates';

export const PROMISE_STATUS_LABELS: Record<PromiseStatus, string> = {
  RECORDED: 'Enregistrée',
  DUE: 'Échéance proche',
  PENDING_VERIFICATION: 'À VÉRIFIER',
  HONORED: 'Honorée (vérifiée)',
  PARTIALLY_HONORED: 'Partiellement honorée (vérifiée)',
  NOT_HONORED: 'Non honorée (vérifiée)',
  DISPUTED: 'Contestée',
};

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

/**
 * Statut d'une promesse (D-002) : le résultat de vérification s'il existe ; sinon déduit des
 * dates, en jours calendaires de Douala. `today` et `promisedDate` au format AAAA-MM-JJ.
 */
export function promiseStatus(
  p: { promisedDate: string; verificationOutcome: PromiseVerificationOutcome | null },
  today: string,
  dueSoonDays: number,
): PromiseStatus {
  if (p.verificationOutcome) return p.verificationOutcome;
  const delta = dayNumber(p.promisedDate) - dayNumber(today);
  if (delta < 0) return 'PENDING_VERIFICATION';
  if (delta <= dueSoonDays) return 'DUE';
  return 'RECORDED';
}

/** Comparaison de montants décimaux en chaîne (jamais par flottant, règle 10). */
export function compareDecimal(a: string, b: string): number {
  const norm = (v: string) => {
    const [i = '0', d = ''] = v.trim().split('.');
    return { i: i.replace(/^0+(?=\d)/, ''), d: d.padEnd(2, '0').slice(0, 2) };
  };
  const x = norm(a);
  const y = norm(b);
  if (x.i.length !== y.i.length) return x.i.length < y.i.length ? -1 : 1;
  const left = `${x.i}${x.d}`;
  const right = `${y.i}${y.d}`;
  return left === right ? 0 : left < right ? -1 : 1;
}

/**
 * Cohérence entre le résultat choisi par le vérificateur et le montant constaté sur la source.
 * Le rapprochement automatique n'existe pas (D-002) : ceci ne contrôle qu'une saisie manuelle.
 */
export function checkPromiseVerification(
  declaredAmount: string,
  verifiedAmount: string,
  outcome: PromiseVerificationOutcome,
): string | null {
  const vsDeclared = compareDecimal(verifiedAmount, declaredAmount);
  const isZero = compareDecimal(verifiedAmount, '0') === 0;
  switch (outcome) {
    case 'HONORED':
      return vsDeclared >= 0
        ? null
        : 'Montant vérifié inférieur au montant promis : promesse partiellement honorée.';
    case 'PARTIALLY_HONORED':
      return !isZero && vsDeclared < 0
        ? null
        : 'Une promesse partiellement honorée suppose un montant vérifié non nul et inférieur au montant promis.';
    case 'NOT_HONORED':
      return isZero ? null : 'Une promesse non honorée suppose un montant vérifié nul.';
    case 'DISPUTED':
      return null;
  }
}

// --------------------------------------------------------------------------------------------
// Couverture des débiteurs (D-019)
// --------------------------------------------------------------------------------------------

export const DEFAULT_COVERAGE_PERIOD_DAYS = 30;

/**
 * Période d'analyse par défaut : les 30 jours qui précèdent la fin du jour de référence (Douala),
 * jour de référence inclus. Bornes : [from, to[.
 */
export function coveragePeriod(referenceDay: string, days = DEFAULT_COVERAGE_PERIOD_DAYS) {
  const to = new Date(Date.parse(`${referenceDay}T00:00:00${DOUALA_UTC_OFFSET}`) + DAY_MS);
  const from = new Date(to.getTime() - days * DAY_MS);
  return { from: from.toISOString(), to: to.toISOString() };
}

export type KpiState = 'OK' | 'NON_CALCULABLE' | 'DONNEES_NON_DISPONIBLES';

export interface RateValue {
  state: KpiState;
  /** Pourcentage arrondi au dixième ; null si l'état n'est pas OK (jamais de 0 de remplacement). */
  value: number | null;
  numerator: number | null;
  denominator: number | null;
}

export function rate(numerator: number | null, denominator: number | null): RateValue {
  if (numerator === null || denominator === null)
    return { state: 'DONNEES_NON_DISPONIBLES', value: null, numerator, denominator };
  if (denominator === 0) return { state: 'NON_CALCULABLE', value: null, numerator, denominator };
  return {
    state: 'OK',
    value: Math.round((numerator / denominator) * 1000) / 10,
    numerator,
    denominator,
  };
}

export interface CoverageInput {
  /** Débiteurs distincts du snapshot retenu (population P) ; null si aucun snapshot. */
  population: ReadonlySet<string> | null;
  /** Débiteurs ayant au moins un rapport de recouvrement soumis dans la période. */
  attempted: ReadonlySet<string>;
  /** Débiteurs dont au moins un de ces rapports indique un contact effectif. */
  contacted: ReadonlySet<string>;
}

export interface Coverage {
  state: KpiState;
  population: number | null;
  withAction: number | null;
  contacted: number | null;
  attemptOnly: number | null;
  withoutAction: number | null;
  coverageRate: RateValue;
  contactRate: RateValue;
}

/** Couverture en distinct : A et C sont toujours restreints à P (un seul snapshot). */
export function computeCoverage(input: CoverageInput): Coverage {
  if (!input.population) {
    return {
      state: 'DONNEES_NON_DISPONIBLES',
      population: null,
      withAction: null,
      contacted: null,
      attemptOnly: null,
      withoutAction: null,
      coverageRate: rate(null, null),
      contactRate: rate(null, null),
    };
  }
  const P = input.population;
  let a = 0;
  let c = 0;
  for (const id of P) {
    const contacted = input.contacted.has(id);
    if (contacted || input.attempted.has(id)) a += 1;
    if (contacted) c += 1;
  }
  return {
    state: P.size === 0 ? 'NON_CALCULABLE' : 'OK',
    population: P.size,
    withAction: a,
    contacted: c,
    attemptOnly: a - c,
    withoutAction: P.size - a,
    coverageRate: rate(a, P.size),
    contactRate: rate(c, P.size),
  };
}

/** Situation d'un débiteur sur la période (filtres de la liste). */
export type DebtorCoverageStatus = 'CONTACTED' | 'ATTEMPT_ONLY' | 'WITHOUT_ACTION';

export const DEBTOR_COVERAGE_LABELS: Record<DebtorCoverageStatus, string> = {
  CONTACTED: 'Contact effectif',
  ATTEMPT_ONLY: 'Tentative sans contact',
  WITHOUT_ACTION: 'Sans action',
};
