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
export const loanRecordSchema = z.object({
  id: z.uuid(),
  sourceSystem: z.string(),
  sourceLoanId: z.string(),
  outstandingBalance: z.string(),
  loanStatus: z.string(),
  daysPastDue: z.number().int(),
  snapshotAt: z.string(),
  guarantees: z.array(
    z.object({
      id: z.uuid(),
      reference: z.string(),
      type: z.string(),
      description: z.string().nullable(),
      addressText: z.string().nullable(),
      locations: z.array(referenceLocationSchema),
    }),
  ),
  guarantors: z.array(
    z.object({
      id: z.uuid(),
      reference: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      description: z.string().nullable(),
      locations: z.array(referenceLocationSchema),
    }),
  ),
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
