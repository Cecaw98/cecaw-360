// Registre des formulaires : code -> version -> définition.
import {
  FORM_COUNTER_VERIFICATION_V1,
  FORM_CREDIT_FIELD_V1,
  FORM_GUARANTEE_LOCATION_V1,
  FORM_MOBILE_SAVINGS_CONTROL_V1,
  FORM_MOBILE_SAVINGS_CONTROL_V2,
  FORM_MOBILE_SAVINGS_CONTROL_V3,
  FORM_POST_DISBURSEMENT_V1,
  FORM_PROSPECTION_V1,
  FORM_RECOVERY_VISIT_V1,
} from './definitions';
import { counterVerificationForm } from './counter-verification';
import type { FormDefinition } from './engine';

export * from './engine';
export * from './counter-verification';
export { COMMON_VISIT_FIELDS } from './definitions';

const ALL: FormDefinition[] = [
  FORM_PROSPECTION_V1,
  FORM_CREDIT_FIELD_V1,
  FORM_POST_DISBURSEMENT_V1,
  FORM_RECOVERY_VISIT_V1,
  FORM_GUARANTEE_LOCATION_V1,
  FORM_MOBILE_SAVINGS_CONTROL_V1,
  FORM_MOBILE_SAVINGS_CONTROL_V2,
  FORM_MOBILE_SAVINGS_CONTROL_V3,
  FORM_COUNTER_VERIFICATION_V1,
];

export const FORM_REGISTRY: Readonly<Record<string, Readonly<Record<number, FormDefinition>>>> =
  Object.freeze(
    ALL.reduce<Record<string, Record<number, FormDefinition>>>((acc, f) => {
      (acc[f.code] ??= {})[f.version] = f;
      return acc;
    }, {}),
  );

export function getForm(code: string, version: number): FormDefinition | undefined {
  return FORM_REGISTRY[code]?.[version];
}

export function latestForm(code: string): FormDefinition | undefined {
  const versions = FORM_REGISTRY[code];
  if (!versions) return undefined;
  return versions[Math.max(...Object.keys(versions).map(Number))];
}

export const ALL_FORMS: readonly FormDefinition[] = ALL;

export interface FormRef {
  code: string;
  version: number;
}

/**
 * Définition effective d'un rapport : celle de sa version figée, composée avec la version du
 * formulaire contrôlé lorsqu'il s'agit d'une contre-vérification (D-024).
 */
export function resolveReportForm(
  form: FormRef,
  controlled?: FormRef | null,
): FormDefinition | undefined {
  const def = getForm(form.code, form.version);
  if (!def || !controlled) return def;
  const target = getForm(controlled.code, controlled.version);
  return target ? counterVerificationForm(def, target) : undefined;
}
