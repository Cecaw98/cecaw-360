// Schémas Zod des contre-vérifications (§4.19, F-014, F-015, D-022, D-024).
import { z } from 'zod';
import {
  COUNTER_VERIFICATION_STATUSES,
  DISCREPANCY_KINDS,
  MISSION_PRIORITIES,
  MISSION_STATUSES,
  SEVERITIES,
} from '../enums/index';
import { paginationQuerySchema } from './common';

const isoDateTime = z.iso.datetime({ offset: true, error: 'Date et heure invalides.' });

export const verificationCreateSchema = z
  .object({
    originalReportId: z.uuid({ error: 'Rapport à contrôler requis.' }),
    assignedToId: z.uuid({ error: 'Contrôleur requis.' }),
    scheduledStartAt: isoDateTime,
    scheduledEndAt: isoDateTime,
    priority: z.enum(MISSION_PRIORITIES).default('NORMAL'),
    instructions: z.string().trim().max(2000).optional(),
  })
  .refine((v) => new Date(v.scheduledEndAt).getTime() > new Date(v.scheduledStartAt).getTime(), {
    message: 'La fin prévue doit être postérieure au début.',
    path: ['scheduledEndAt'],
  });
export type VerificationCreateInput = z.infer<typeof verificationCreateSchema>;

export const verificationListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(COUNTER_VERIFICATION_STATUSES).optional(),
  overall: z.enum(['CONCORDANT', 'DIVERGENT', 'NON_VERIFIABLE']).optional(),
  agencyId: z.uuid().optional(),
  originalReportId: z.uuid().optional(),
});
export type VerificationListQuery = z.infer<typeof verificationListQuerySchema>;

/** Qualification d'un écart par l'encadrement : la gravité n'est jamais déduite (D-022). */
export const discrepancyQualifySchema = z.object({
  severity: z.enum(SEVERITIES, { error: 'Gravité requise.' }),
  comment: z.string().trim().max(1000).optional(),
});
export type DiscrepancyQualifyInput = z.infer<typeof discrepancyQualifySchema>;

export const fieldCodeParamSchema = z.object({
  id: z.uuid(),
  fieldCode: z
    .string()
    .regex(/^[A-Za-z_][\w]{0,63}$/)
    .max(64),
});

const person = z.object({ id: z.uuid(), name: z.string() });
const overallSchema = z.enum(['CONCORDANT', 'DIVERGENT', 'NON_VERIFIABLE']).nullable();

export const verificationSummarySchema = z.object({
  id: z.uuid(),
  status: z.enum(COUNTER_VERIFICATION_STATUSES),
  overall: overallSchema,
  conclusion: z.string().nullable(),
  agency: z.object({ id: z.uuid(), name: z.string() }),
  originalMission: z.object({ id: z.uuid(), reference: z.string(), title: z.string() }),
  originalReportId: z.uuid(),
  verificationMission: z
    .object({
      id: z.uuid(),
      reference: z.string(),
      status: z.enum(MISSION_STATUSES),
      scheduledStartAt: z.string().nullable(),
    })
    .nullable(),
  originalAuthor: person,
  verifier: person,
  counts: z.record(z.enum(DISCREPANCY_KINDS), z.number()).nullable(),
  /** Écarts non concordants dont la gravité n'est pas encore fixée. */
  toQualify: z.number(),
  createdAt: z.string(),
  submittedAt: z.string().nullable(),
});
export type VerificationSummary = z.infer<typeof verificationSummarySchema>;

export const comparisonRowSchema = z.object({
  fieldCode: z.string(),
  label: z.string(),
  section: z.string(),
  comparable: z.boolean(),
  kind: z.enum(DISCREPANCY_KINDS).nullable(),
  originalDisplay: z.string(),
  verifiedDisplay: z.string(),
  severity: z.enum(SEVERITIES).nullable(),
  comment: z.string().nullable(),
  /** Action corrective ouverte sur cet écart (lot 4.2). */
  actionId: z.uuid().nullable(),
});
export type ComparisonRowView = z.infer<typeof comparisonRowSchema>;

export const verificationDetailSchema = verificationSummarySchema.extend({
  instructions: z.string().nullable(),
  verificationReportId: z.uuid().nullable(),
  performedAt: z.string().nullable(),
  /** Hash du rapport initial, recalculé à la lecture : prouve qu'il n'a pas été modifié. */
  originalReportHash: z.string().nullable(),
  originalReportHashVerified: z.boolean().nullable(),
  comparison: z.array(comparisonRowSchema),
  allowedActions: z.array(z.string()),
});
export type VerificationDetail = z.infer<typeof verificationDetailSchema>;

export const eligibleVerifierSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  employeeCode: z.string(),
  roles: z.array(z.string()),
});
export type EligibleVerifier = z.infer<typeof eligibleVerifierSchema>;

/**
 * Contexte d'une mission de contre-vérification, lu par la PWA du contrôleur. Il donne la cible
 * et le formulaire contrôlé, mais JAMAIS le constat initial (indépendance du contrôle).
 */
export const counterVerificationContextSchema = z.object({
  verificationId: z.uuid(),
  originalMissionReference: z.string(),
  originalMissionType: z.string(),
  controlledTarget: z.object({ type: z.string(), id: z.uuid(), label: z.string() }),
  controlledForm: z.object({ code: z.string(), version: z.number() }),
});
export type CounterVerificationContext = z.infer<typeof counterVerificationContextSchema>;
