import { z } from 'zod';
import { gpsCaptureSchema } from './execution';
export const CLIENT_LOCATION_TYPES = {
  HOME: 'Domicile du client',
  BUSINESS: 'Activité du client',
  GUARANTEE: 'Emplacement de la garantie',
  GUARANTOR_HOME: 'Domicile de la caution',
  OTHER: 'Autre lieu',
} as const;
export const referenceLocationSchema = z.object({
  id: z.uuid(),
  locationType: z.string(),
  addressText: z.string().nullable(),
  neighborhood: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  accuracyMeters: z.number().nullable(),
  verificationStatus: z.string(),
});
export const clientSummarySchema = z.object({
  id: z.uuid(),
  sourceSystem: z.string(),
  sourceClientId: z.string(),
  displayName: z.string(),
  clientType: z.string(),
  status: z.string(),
  agency: z.object({ id: z.uuid(), code: z.string(), name: z.string() }),
});
export const clientRecordSchema = clientSummarySchema.extend({
  phone: z.string().nullable(),
  sourceSnapshotAt: z.string().nullable(),
  locations: z.array(referenceLocationSchema),
});
/**
 * Origine d'une garantie ou d'une caution (D-041) : référence importée du système bancaire, ou
 * déclaration terrain CECAW 360 non rapprochée. Les deux ne sont jamais fusionnées.
 */
export const GUARANTEE_ORIGINS = ['IMPORTED', 'FIELD_DECLARED'] as const;
export const GUARANTEE_ORIGIN_LABELS: Record<(typeof GUARANTEE_ORIGINS)[number], string> = {
  IMPORTED: 'Référence importée',
  FIELD_DECLARED: 'Déclarée sur le terrain, non rapprochée du système bancaire',
};
const originFields = {
  origin: z.enum(GUARANTEE_ORIGINS),
  /** Horodatage de saisie sur le terminal, pour une déclaration terrain. */
  declaredAt: z.string().nullable(),
  declaredBy: z.string().nullable(),
};
export const guaranteeRecordSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  type: z.string(),
  description: z.string().nullable(),
  addressText: z.string().nullable(),
  locations: z.array(referenceLocationSchema),
  ...originFields,
});
export const guarantorRecordSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  description: z.string().nullable(),
  locations: z.array(referenceLocationSchema),
  ...originFields,
});
export type GuaranteeRecord = z.infer<typeof guaranteeRecordSchema>;
export type GuarantorRecord = z.infer<typeof guarantorRecordSchema>;

export const loanRecordSchema = z.object({
  id: z.uuid(),
  sourceSystem: z.string(),
  sourceLoanId: z.string(),
  outstandingBalance: z.string(),
  loanStatus: z.string(),
  daysPastDue: z.number().int(),
  snapshotAt: z.string(),
  guarantees: z.array(guaranteeRecordSchema),
  guarantors: z.array(guarantorRecordSchema),
});
export const clientPlaceSchema = z
  .object({
    ownerType: z.enum(['CLIENT', 'GUARANTEE', 'GUARANTOR']),
    ownerId: z.uuid(),
    locationType: z.enum(['HOME', 'BUSINESS', 'GUARANTEE', 'GUARANTOR_HOME', 'OTHER']),
    addressText: z.string().trim().min(3).max(300),
    neighborhood: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    description: z.string().trim().max(300).optional(),
    gps: gpsCaptureSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const allowed =
      v.ownerType === 'CLIENT'
        ? ['HOME', 'BUSINESS', 'OTHER']
        : v.ownerType === 'GUARANTEE'
          ? ['GUARANTEE', 'OTHER']
          : ['GUARANTOR_HOME', 'BUSINESS', 'OTHER'];
    if (!allowed.includes(v.locationType))
      ctx.addIssue({
        code: 'custom',
        path: ['locationType'],
        message: 'Type de lieu incompatible avec le propriétaire.',
      });
  });
export const clientPlacesCreateSchema = z
  .object({
    recordedAtDevice: z.iso.datetime({ offset: true }),
    locations: z.array(clientPlaceSchema).min(1).max(20),
  })
  .strict();
export type ClientRecord = z.infer<typeof clientRecordSchema>;
export type ClientSummary = z.infer<typeof clientSummarySchema>;
export type LoanRecord = z.infer<typeof loanRecordSchema>;
export type ClientPlaceInput = z.infer<typeof clientPlaceSchema>;
export type ClientPlacesCreate = z.infer<typeof clientPlacesCreateSchema>;

export const portfolioQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  agencyId: z.uuid().optional(),
  status: z.string().trim().max(80).optional(),
  late: z.enum(['true', 'false']).optional(),
});
export const portfolioLoanSummarySchema = loanRecordSchema
  .omit({ guarantees: true, guarantors: true })
  .extend({ client: clientSummarySchema });
export const portfolioLoanSchema = loanRecordSchema.extend({ client: clientSummarySchema });
export const portfolioStatsSchema = z.object({
  total: z.number().int(),
  late: z.number().int(),
  outstandingBalance: z.string().nullable(),
  latestSnapshotAt: z.string().nullable(),
});
export type PortfolioQuery = z.infer<typeof portfolioQuerySchema>;
export type PortfolioLoanSummary = z.infer<typeof portfolioLoanSummarySchema>;
export type PortfolioLoan = z.infer<typeof portfolioLoanSchema>;
export type PortfolioStats = z.infer<typeof portfolioStatsSchema>;

// ------------------------------------------------------------ saisie terrain (D-041)

const placeShape = {
  addressText: z.string().trim().min(3).max(300),
  neighborhood: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  description: z.string().trim().max(300).optional(),
  gps: gpsCaptureSchema.optional(),
};
const guaranteePlaceSchema = z
  .object({ locationType: z.enum(['GUARANTEE', 'OTHER']), ...placeShape })
  .strict();
const guarantorPlaceSchema = z
  .object({ locationType: z.enum(['GUARANTOR_HOME', 'BUSINESS', 'OTHER']), ...placeShape })
  .strict();

const declaration = {
  recordedAtDevice: z.iso.datetime({ offset: true }),
  /** Vrai si la saisie a transité par la file hors connexion (horodatage de synchronisation). */
  offlineQueued: z.boolean().optional(),
};

export const guaranteeCreateSchema = z
  .object({
    ...declaration,
    guaranteeType: z.string().trim().min(2, 'Type de garantie obligatoire.').max(50),
    description: z.string().trim().max(500).optional(),
    addressText: z.string().trim().max(300).optional(),
    /** Le bien appartient au titulaire du crédit (sinon : à un tiers, décrit en description). */
    ownedByBorrower: z.boolean().default(true),
    locations: z.array(guaranteePlaceSchema).max(3).default([]),
  })
  .strict();
export const guarantorCreateSchema = z
  .object({
    ...declaration,
    name: z.string().trim().min(2, 'Nom de la caution obligatoire.').max(200),
    phone: z.string().trim().max(30).optional(),
    description: z.string().trim().max(500).optional(),
    locations: z.array(guarantorPlaceSchema).max(3).default([]),
  })
  .strict();
export type GuaranteeCreate = z.input<typeof guaranteeCreateSchema>;
export type GuarantorCreate = z.input<typeof guarantorCreateSchema>;
export type GuaranteeCreateParsed = z.infer<typeof guaranteeCreateSchema>;
export type GuarantorCreateParsed = z.infer<typeof guarantorCreateSchema>;
