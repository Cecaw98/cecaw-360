// Schémas Zod du recouvrement : débiteurs, couverture, promesses (§4.21–4.23, D-002, D-019, D-026).
import { z } from 'zod';
import { PROMISE_STATUSES, PROMISE_VERIFICATION_OUTCOMES } from '../enums/index';
import { paginationQuerySchema } from './common';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ).');
const decimal = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,2})?$/, 'Montant invalide (ex. 150000 ou 150000.50).');

/** Filtres communs : snapshot (défaut : le plus récent), agence, période (défaut : 30 jours). */
export const coverageQuerySchema = z.object({
  snapshotDate: day.optional(),
  agencyId: z.uuid().optional(),
  /** Jour de référence de la période (défaut : aujourd'hui à Douala). */
  referenceDate: day.optional(),
  periodDays: z.coerce.number().int().min(1).max(366).optional(),
});
export type CoverageQuery = z.infer<typeof coverageQuerySchema>;

export const debtorListQuerySchema = paginationQuerySchema.merge(coverageQuerySchema).extend({
  coverage: z.enum(['CONTACTED', 'ATTEMPT_ONLY', 'WITHOUT_ACTION', 'WITH_ACTION']).optional(),
  q: z.string().trim().max(80).optional(),
});
export type DebtorListQuery = z.infer<typeof debtorListQuerySchema>;

const rateSchema = z.object({
  state: z.enum(['OK', 'NON_CALCULABLE', 'DONNEES_NON_DISPONIBLES']),
  value: z.number().nullable(),
  numerator: z.number().nullable(),
  denominator: z.number().nullable(),
});

const coverageCore = z.object({
  state: z.enum(['OK', 'NON_CALCULABLE', 'DONNEES_NON_DISPONIBLES']),
  population: z.number().nullable(),
  withAction: z.number().nullable(),
  contacted: z.number().nullable(),
  attemptOnly: z.number().nullable(),
  withoutAction: z.number().nullable(),
  coverageRate: rateSchema,
  contactRate: rateSchema,
});

export const coverageResponseSchema = coverageCore.extend({
  snapshotDate: z.string().nullable(),
  /** Arrêtés disponibles dans le périmètre, du plus récent au plus ancien. */
  availableSnapshots: z.array(z.string()),
  period: z.object({ from: z.string(), to: z.string(), days: z.number() }),
  byAgency: z.array(coverageCore.extend({ agency: z.object({ id: z.uuid(), name: z.string() }) })),
  computedAt: z.string(),
  source: z.string(),
});
export type CoverageResponse = z.infer<typeof coverageResponseSchema>;

export const debtorRowSchema = z.object({
  clientId: z.uuid(),
  displayName: z.string(),
  sourceClientId: z.string(),
  sourceSystem: z.string(),
  agency: z.object({ id: z.uuid(), name: z.string() }),
  loans: z.array(
    z.object({
      id: z.uuid(),
      sourceLoanId: z.string(),
      overdueAmount: z.string(),
      daysPastDue: z.number(),
      classification: z.string(),
    }),
  ),
  overdueAmount: z.string(),
  maxDaysPastDue: z.number(),
  responsibleAgent: z.string().nullable(),
  coverage: z.enum(['CONTACTED', 'ATTEMPT_ONLY', 'WITHOUT_ACTION']),
  interventions: z.number(),
  lastIntervention: z.string().nullable(),
  lastEffectiveContact: z.string().nullable(),
  openActions: z.number(),
  promises: z.object({ count: z.number(), latestStatus: z.enum(PROMISE_STATUSES).nullable() }),
  nextIntervention: z.string().nullable(),
});
export type DebtorRow = z.infer<typeof debtorRowSchema>;

export const debtorListResponseSchema = z.object({
  items: z.array(debtorRowSchema),
  page: z.number(),
  pageSize: z.number(),
  total: z.number(),
  snapshotDate: z.string().nullable(),
  period: z.object({ from: z.string(), to: z.string(), days: z.number() }),
});
export type DebtorListResponse = z.infer<typeof debtorListResponseSchema>;

// --- Promesses de paiement -----------------------------------------------------------------
export const promiseCreateSchema = z.object({
  missionId: z.uuid({ error: 'Mission de recouvrement requise.' }),
  loanId: z.uuid().optional(),
  declaredAmount: decimal,
  promisedDate: day,
});
export type PromiseCreateInput = z.infer<typeof promiseCreateSchema>;

export const promiseVerifySchema = z.object({
  outcome: z.enum(PROMISE_VERIFICATION_OUTCOMES, { error: 'Résultat requis.' }),
  verifiedPaymentAmount: decimal,
  verifiedAt: day,
  verificationSource: z
    .string({ error: 'La source de vérification est obligatoire.' })
    .trim()
    .min(3, 'La source de vérification est obligatoire (référence du relevé, etc.).')
    .max(200),
  comment: z.string().trim().max(1000).optional(),
});
export type PromiseVerifyInput = z.infer<typeof promiseVerifySchema>;

export const promiseListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PROMISE_STATUSES).optional(),
  agencyId: z.uuid().optional(),
  debtorClientId: z.uuid().optional(),
  missionId: z.uuid().optional(),
});
export type PromiseListQuery = z.infer<typeof promiseListQuerySchema>;

export const promiseViewSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(PROMISE_STATUSES),
  debtor: z.object({ id: z.uuid(), displayName: z.string() }),
  agency: z.object({ id: z.uuid(), name: z.string() }),
  loan: z.object({ id: z.uuid(), sourceLoanId: z.string() }).nullable(),
  mission: z.object({ id: z.uuid(), reference: z.string() }),
  recordedBy: z.object({ id: z.uuid(), name: z.string() }),
  declaredAmount: z.string(),
  promisedDate: z.string(),
  verifiedPaymentAmount: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  verifiedBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  verificationSource: z.string().nullable(),
  verificationComment: z.string().nullable(),
  createdAt: z.string(),
  allowedActions: z.array(z.string()),
});
export type PromiseView = z.infer<typeof promiseViewSchema>;
