// Schémas Zod des missions (§4.3, §8) — partagés par l'API, le web et le mobile.
import { z } from 'zod';
import {
  MISSION_DOMAINS,
  MISSION_PRIORITIES,
  MISSION_STATUSES,
  type MissionStatus,
} from '../enums/index';
import { paginationQuerySchema } from './common';
import { counterVerificationContextSchema } from './verifications';

const isoDateTime = z.iso.datetime({ offset: true, error: 'Date et heure invalides.' });
export const supervisionStopRecordSchema = z.object({
  outcome: z.enum(['CHECKED', 'ABSENT']),
  recordedAtDevice: isoDateTime,
  offline: z.boolean(),
});
export type SupervisionStopRecordInput = z.infer<typeof supervisionStopRecordSchema>;

const reason = z
  .string({ error: 'Un motif est obligatoire.' })
  .trim()
  .min(3, 'Un motif est obligatoire (3 caractères minimum).')
  .max(500);

/** Cibles prises en charge à la création (les garanties et crédits arrivent à l'étape 4). */
export const CREATABLE_TARGET_TYPES = ['CLIENT', 'PROSPECT'] as const;

const schedule = {
  scheduledStartAt: isoDateTime,
  scheduledEndAt: isoDateTime,
};

function endAfterStart(v: { scheduledStartAt?: string; scheduledEndAt?: string }) {
  return (
    !v.scheduledStartAt ||
    !v.scheduledEndAt ||
    new Date(v.scheduledEndAt).getTime() > new Date(v.scheduledStartAt).getTime()
  );
}
const END_AFTER_START = {
  message: 'La fin prévue doit être postérieure au début.',
  path: ['scheduledEndAt'],
};

export const missionCreateSchema = z
  .object({
    collectorCode: z.string().trim().min(1).max(64).optional(),
    clientIds: z.array(z.uuid()).min(1).max(500).optional(),
    missionTypeId: z.uuid({ error: 'Type de mission requis.' }),
    title: z.string().trim().min(3, 'Objet requis (3 caractères minimum).').max(160),
    description: z.string().trim().max(2000).optional(),
    agencyId: z.uuid({ error: 'Agence requise.' }),
    zoneId: z.uuid().optional(),
    targetType: z.enum(CREATABLE_TARGET_TYPES, { error: 'Type de cible invalide.' }),
    targetId: z.uuid({ error: 'Cible requise.' }),
    locationId: z.uuid().optional(),
    assignedToId: z.uuid().optional(),
    priority: z.enum(MISSION_PRIORITIES).default('NORMAL'),
    spontaneous: z.boolean().default(false),
    spontaneousReason: z.string().trim().max(500).optional(),
    duplicateJustification: z.string().trim().max(500).optional(),
    ...schedule,
  })
  .refine(endAfterStart, END_AFTER_START)
  .refine((v) => !v.spontaneous || (v.spontaneousReason?.length ?? 0) >= 3, {
    message: 'Le motif de la sortie spontanée est obligatoire.',
    path: ['spontaneousReason'],
  });
export type MissionCreateInput = z.infer<typeof missionCreateSchema>;

export const missionUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().max(2000).nullable(),
    priority: z.enum(MISSION_PRIORITIES),
    zoneId: z.uuid().nullable(),
    locationId: z.uuid().nullable(),
    ...schedule,
  })
  .partial()
  .refine(endAfterStart, END_AFTER_START)
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });
export type MissionUpdateInput = z.infer<typeof missionUpdateSchema>;

export const missionAssignSchema = z.object({
  agentId: z.uuid({ error: 'Agent requis.' }),
  reason: z.string().trim().max(500).optional(),
});

export const missionPostponeSchema = z
  .object({
    reason,
    scheduledStartAt: isoDateTime.optional(),
    scheduledEndAt: isoDateTime.optional(),
  })
  .refine(endAfterStart, END_AFTER_START);

export const missionRescheduleSchema = z
  .object({ ...schedule, reason: z.string().trim().max(500).optional() })
  .refine(endAfterStart, END_AFTER_START);

export const missionCancelSchema = z.object({ reason });

const csv = <T extends z.ZodType>(item: T) =>
  z
    .union([item, z.array(item)])
    .optional()
    .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]));

export const MISSION_SORTS = [
  'scheduledStartAt:asc',
  'scheduledStartAt:desc',
  'createdAt:desc',
] as const;

export const missionListQuerySchema = paginationQuerySchema.extend({
  agencyId: csv(z.uuid()),
  agentId: z.uuid().optional(),
  priority: z.enum(MISSION_PRIORITIES).optional(),
  status: csv(z.enum(MISSION_STATUSES)),
  domain: z.enum(MISSION_DOMAINS).optional(),
  missionTypeId: z.uuid().optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  late: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  spontaneous: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(MISSION_SORTS).default('scheduledStartAt:desc'),
});
export type MissionListQuery = z.infer<typeof missionListQuerySchema>;

export const missionCalendarQuerySchema = z
  .object({
    from: isoDateTime,
    to: isoDateTime,
    agencyId: csv(z.uuid()),
    agentId: z.uuid().optional(),
    domain: z.enum(MISSION_DOMAINS).optional(),
  })
  .refine((v) => new Date(v.to).getTime() > new Date(v.from).getTime(), {
    message: 'La fin de période doit être postérieure au début.',
    path: ['to'],
  })
  .refine((v) => new Date(v.to).getTime() - new Date(v.from).getTime() <= 62 * 86_400_000, {
    message: 'La période du calendrier est limitée à 62 jours.',
    path: ['to'],
  });

export const duplicateCheckQuerySchema = z.object({
  targetType: z.enum(CREATABLE_TARGET_TYPES),
  targetId: z.uuid(),
  scheduledStartAt: isoDateTime,
  excludeMissionId: z.uuid().optional(),
});

// --- Sorties ---------------------------------------------------------------------------------

export const missionSummarySchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  title: z.string(),
  status: z.enum(MISSION_STATUSES),
  priority: z.enum(MISSION_PRIORITIES),
  late: z.boolean(),
  spontaneous: z.boolean(),
  scheduledStartAt: z.iso.datetime().nullable(),
  scheduledEndAt: z.iso.datetime().nullable(),
  missionType: z.object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    domain: z.enum(MISSION_DOMAINS),
  }),
  agency: z.object({ id: z.uuid(), code: z.string(), name: z.string() }),
  assignedTo: z
    .object({ id: z.uuid(), employeeCode: z.string(), firstName: z.string(), lastName: z.string() })
    .nullable(),
  target: z.object({ type: z.string(), id: z.uuid(), label: z.string() }),
});
export type MissionSummary = z.infer<typeof missionSummarySchema>;

export const duplicateWarningSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  title: z.string(),
  status: z.enum(MISSION_STATUSES),
  scheduledStartAt: z.iso.datetime().nullable(),
  assignedTo: z.string().nullable(),
});
export type DuplicateWarning = z.infer<typeof duplicateWarningSchema>;

export const missionDetailSchema = missionSummarySchema.extend({
  supervisionStops: z
    .array(
      z.object({
        clientId: z.uuid(),
        name: z.string(),
        collectorName: z.string(),
        outcome: z.enum(['CHECKED', 'ABSENT']).nullable(),
        visitedAt: z.string().nullable(),
      }),
    )
    .optional(),
  description: z.string().nullable(),
  zone: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  spontaneousReason: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  postponedReason: z.string().nullable(),
  duplicateJustification: z.string().nullable(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  missionTypeRules: z.object({
    requiresGps: z.boolean(),
    requiresPhoto: z.boolean(),
    requiresSupervisorReview: z.boolean(),
    spontaneousAllowed: z.boolean(),
  }),
  allowedActions: z.array(z.string()),
  assignments: z.array(
    z.object({
      id: z.uuid(),
      agent: z.string(),
      assignedBy: z.string(),
      assignedAt: z.iso.datetime(),
      revokedAt: z.iso.datetime().nullable(),
      reason: z.string().nullable(),
    }),
  ),
  statusHistory: z.array(
    z.object({
      id: z.uuid(),
      fromStatus: z.enum(MISSION_STATUSES).nullable(),
      toStatus: z.enum(MISSION_STATUSES),
      action: z.string(),
      reason: z.string().nullable(),
      changedBy: z.string(),
      changedAt: z.iso.datetime(),
      previousScheduledStartAt: z.iso.datetime().nullable(),
      newScheduledStartAt: z.iso.datetime().nullable(),
    }),
  ),
  duplicateWarnings: z.array(duplicateWarningSchema),
  /** Mission de contre-vérification : cible et formulaire contrôlés, sans le constat initial. */
  counterVerification: counterVerificationContextSchema.nullable(),
});
export type MissionDetail = z.infer<typeof missionDetailSchema>;

/** Catégories exclusives du calendrier (F-004). */
export const CALENDAR_CATEGORIES = ['planned', 'done', 'postponed', 'cancelled', 'late'] as const;
export type CalendarCategory = (typeof CALENDAR_CATEGORIES)[number];

export const CALENDAR_CATEGORY_LABELS: Record<CalendarCategory, string> = {
  planned: 'Prévues',
  done: 'Réalisées',
  postponed: 'Reportées',
  cancelled: 'Annulées',
  late: 'En retard',
};

export function calendarCategory(status: MissionStatus, late: boolean): CalendarCategory | null {
  if (status === 'DRAFT') return null;
  if (status === 'REPORT_SUBMITTED' || status === 'CLOSED') return 'done';
  if (status === 'POSTPONED') return 'postponed';
  if (status === 'CANCELLED') return 'cancelled';
  return late ? 'late' : 'planned';
}

export const calendarDaySchema = z.object({
  date: z.string(),
  total: z.number(),
  planned: z.number(),
  done: z.number(),
  postponed: z.number(),
  cancelled: z.number(),
  late: z.number(),
});

export const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  DRAFT: 'Brouillon',
  PLANNED: 'Planifiée',
  DECLARED: 'Déclarée',
  ASSIGNED: 'Affectée',
  ACCEPTED: 'Acceptée',
  IN_PROGRESS: 'En cours',
  REPORT_SUBMITTED: 'Rapport soumis',
  CLOSED: 'Clôturée',
  POSTPONED: 'Reportée',
  CANCELLED: 'Annulée',
};

export const PRIORITY_LABELS = {
  LOW: 'Basse',
  NORMAL: 'Normale',
  HIGH: 'Haute',
  URGENT: 'Urgente',
} as const;

export const missionBoardStatsSchema = z.object({
  total: z.number().int(),
  closed: z.number().int(),
  working: z.number().int(),
  late: z.number().int(),
  progress: z.number().nullable(),
  counts: z.array(z.object({ status: z.enum(MISSION_STATUSES), count: z.number().int() })),
});
export type MissionBoardStats = z.infer<typeof missionBoardStatsSchema>;
