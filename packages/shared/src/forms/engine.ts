// Moteur générique des formulaires métier versionnés (§4.9, D-018).
// Un formulaire est une DONNÉE (liste de champs) ; le moteur de missions et de rapports n'a
// aucun code spécifique à un formulaire. Le même schéma valide le mobile, le web et l'API.
import { z } from 'zod';
import type { MissionDomain } from '../enums/index';

/** Liste fermée des types de champ (ajouter un type = modifier le moteur, DynamicForm et les tests). */
export const FORM_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'decimal',
  'date',
  'select',
  'multiselect',
  'boolean',
  'phone',
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export interface FormOption {
  value: string;
  label: string;
}

export interface FormField {
  /** Code stable et unique dans le formulaire : sert aussi à la comparaison des constats. */
  code: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  section: string;
  help?: string;
  options?: readonly FormOption[];
  min?: number;
  max?: number;
  readOnly?: boolean;
  /** Champ affiché et exigé seulement si un autre champ a la valeur indiquée. */
  showIf?: { field: string; equals: string | boolean };
}

export interface FormDefinition {
  code: string;
  version: number;
  name: string;
  domain: MissionDomain;
  fields: readonly FormField[];
  /** Règles transverses (messages en français), appliquées à la soumission. */
  rules?: readonly { message: string; path: string; test: (payload: FormPayload) => boolean }[];
}

export type FormValue = string | number | boolean | string[] | null;
export type FormPayload = Record<string, FormValue | undefined>;

const DECIMAL = /^\d{1,15}(\.\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function valueSchema(field: FormField): z.ZodType {
  switch (field.type) {
    case 'text':
    case 'phone':
      return z
        .string()
        .trim()
        .max(field.max ?? 300);
    case 'textarea':
      return z
        .string()
        .trim()
        .max(field.max ?? 4000);
    case 'number': {
      let s = z.number({ error: 'Nombre attendu.' });
      if (field.min !== undefined) s = s.min(field.min, `Minimum : ${field.min}.`);
      if (field.max !== undefined) s = s.max(field.max, `Maximum : ${field.max}.`);
      return s;
    }
    case 'decimal':
      // Montants en chaîne décimale (jamais en flottant), convertis en Decimal côté base.
      return z.string().trim().regex(DECIMAL, 'Montant invalide (ex. 150000 ou 150000.50).');
    case 'date':
      return z.string().regex(DATE, 'Date invalide.');
    case 'select':
      return z.enum((field.options ?? []).map((o) => o.value) as [string, ...string[]], {
        error: 'Choix invalide.',
      });
    case 'multiselect':
      return z.array(z.enum((field.options ?? []).map((o) => o.value) as [string, ...string[]]));
    case 'boolean':
      return z.boolean({ error: 'Réponse oui / non attendue.' });
  }
}

export function isFieldVisible(field: FormField, payload: FormPayload): boolean {
  return !field.showIf || payload[field.showIf.field] === field.showIf.equals;
}

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/**
 * Schéma de validation d'un formulaire.
 * - `draft` : tous les champs facultatifs (brouillon incomplet accepté), types contrôlés ;
 * - `submit` : champs obligatoires visibles exigés, règles transverses appliquées.
 * Les champs inconnus sont refusés (pas de donnée hors formulaire).
 */
export function payloadSchema(def: FormDefinition, mode: 'draft' | 'submit') {
  const shape: Record<string, z.ZodType> = {};
  for (const f of def.fields) shape[f.code] = valueSchema(f).nullable().optional();
  return z
    .object(shape)
    .strict()
    .superRefine((raw, ctx) => {
      if (mode === 'draft') return;
      const payload = raw as FormPayload;
      for (const f of def.fields) {
        if (f.required && isFieldVisible(f, payload) && isEmpty(payload[f.code])) {
          ctx.addIssue({
            code: 'custom',
            path: [f.code],
            message: `« ${f.label} » est obligatoire.`,
          });
        }
      }
      for (const rule of def.rules ?? []) {
        if (!rule.test(payload))
          ctx.addIssue({ code: 'custom', path: [rule.path], message: rule.message });
      }
    });
}

/** Description sérialisable (sans fonctions) enregistrée dans FormTemplate.schemaJson. */
export function serializableDefinition(def: FormDefinition) {
  return {
    code: def.code,
    version: def.version,
    name: def.name,
    domain: def.domain,
    fields: def.fields,
    rules: (def.rules ?? []).map((r) => ({ message: r.message, path: r.path })),
  };
}
