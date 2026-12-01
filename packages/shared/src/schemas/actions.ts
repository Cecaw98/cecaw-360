// Schémas Zod des actions de suivi, notifications et alertes (§4.20, F-016, F-017, D-021, D-025).
import { z } from 'zod';
import { ACTION_STATUSES, MISSION_PRIORITIES } from '../enums/index';
import { ACTION_EVENT_KINDS, ACTION_TYPES, STORED_ACTION_STATUSES } from '../workflows/action';
import { paginationQuerySchema } from './common';

const isoDateTime = z.iso.datetime({ offset: true, error: 'Date et heure invalides.' });
const comment = z
  .string({ error: 'Un motif est obligatoire.' })
  .trim()
  .min(3, 'Un motif est obligatoire (3 caractères minimum).')
  .max(1000);

export const actionCreateSchema = z
  .object({
    actionType: z.enum(ACTION_TYPES, { error: 'Type d’action requis.' }),
    description: z.string().trim().min(3, 'Description requise.').max(2000),
    dueAt: isoDateTime,
    priority: z.enum(MISSION_PRIORITIES).default('NORMAL'),
    assignedToId: z.uuid({ error: 'Responsable requis.' }),
    /** Mission d'origine (F-016). */
    missionId: z.uuid().optional(),
    /** Écart de contre-vérification à corriger (action corrective). */
    discrepancy: z.object({ verificationId: z.uuid(), fieldCode: z.string().max(64) }).optional(),
  })
  .refine((v) => v.missionId || v.discrepancy, {
    message: 'Une action se rattache à une mission ou à un écart de contre-vérification.',
    path: ['missionId'],
  });
export type ActionCreateInput = z.infer<typeof actionCreateSchema>;

/** Modification par l'encadrement : toujours motivée et historisée. */
export const actionUpdateSchema = z
  .object({
    dueAt: isoDateTime.optional(),
    assignedToId: z.uuid().optional(),
    priority: z.enum(MISSION_PRIORITIES).optional(),
    description: z.string().trim().min(3).max(2000).optional(),
    reason: comment,
  })
  .refine(
    (v) =>
      v.dueAt !== undefined ||
      v.assignedToId !== undefined ||
      v.priority !== undefined ||
      v.description !== undefined,
    { message: 'Aucune modification fournie.' },
  );
export type ActionUpdateInput = z.infer<typeof actionUpdateSchema>;

const deviceTime = z.iso.datetime({ offset: true, error: 'Heure du terminal invalide.' });

/** Transitions : rejouables depuis la file hors connexion (Idempotency-Key). */
export const actionStartSchema = z.object({ recordedAtDevice: deviceTime });
export const actionCompleteSchema = z.object({
  recordedAtDevice: deviceTime,
  note: z
    .string({ error: 'Le compte rendu de réalisation est obligatoire.' })
    .trim()
    .min(5, 'Décrivez ce qui a été fait (5 caractères minimum).')
    .max(2000),
  evidenceId: z.uuid().optional(),
});
export const actionCommentSchema = z.object({ comment });
export const actionOptionalCommentSchema = z.object({
  comment: z.string().trim().max(1000).optional(),
});

export const actionListQuerySchema = paginationQuerySchema.extend({
  /** Statut affiché : OVERDUE est déduit de l'échéance. */
  status: z.enum(ACTION_STATUSES).optional(),
  /** Ouvertes : OPEN + IN_PROGRESS (échues comprises). */
  open: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  escalated: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  actionType: z.enum(ACTION_TYPES).optional(),
  agencyId: z.uuid().optional(),
  assignedToId: z.uuid().optional(),
  missionId: z.uuid().optional(),
  dueFrom: isoDateTime.optional(),
  dueTo: isoDateTime.optional(),
  /** Recherche par référence ou description. */
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['dueAt:asc', 'dueAt:desc', 'createdAt:desc']).default('dueAt:asc'),
});
export type ActionListQuery = z.infer<typeof actionListQuerySchema>;

const person = z.object({ id: z.uuid(), name: z.string() });

export const actionSummarySchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  actionType: z.enum(ACTION_TYPES),
  description: z.string(),
  status: z.enum(ACTION_STATUSES),
  storedStatus: z.enum(STORED_ACTION_STATUSES),
  overdue: z.boolean(),
  priority: z.enum(MISSION_PRIORITIES),
  dueAt: z.string(),
  agency: z.object({ id: z.uuid(), name: z.string() }),
  assignedTo: person,
  mission: z.object({ id: z.uuid(), reference: z.string(), title: z.string() }).nullable(),
  clientLabel: z.string().nullable(),
  fromReport: z.boolean(),
  escalatedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type ActionSummary = z.infer<typeof actionSummarySchema>;

export const actionDetailSchema = actionSummarySchema.extend({
  createdBy: person,
  sourceReportId: z.uuid().nullable(),
  startedAt: z.string().nullable(),
  completedAtDevice: z.string().nullable(),
  completedReceivedAt: z.string().nullable(),
  completedOnTime: z.boolean().nullable(),
  completionNote: z.string().nullable(),
  completionEvidenceId: z.uuid().nullable(),
  verifiedAt: z.string().nullable(),
  verifiedBy: person.nullable(),
  closureReason: z.string().nullable(),
  lastReminderAt: z.string().nullable(),
  discrepancies: z.array(
    z.object({ verificationId: z.uuid(), fieldCode: z.string(), label: z.string() }),
  ),
  history: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(ACTION_EVENT_KINDS),
      fromStatus: z.enum(ACTION_STATUSES).nullable(),
      toStatus: z.enum(ACTION_STATUSES),
      comment: z.string().nullable(),
      changedBy: z.string(),
      changedAt: z.string(),
    }),
  ),
  allowedActions: z.array(z.string()),
});
export type ActionDetail = z.infer<typeof actionDetailSchema>;

export const actionAssigneeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  employeeCode: z.string(),
  roles: z.array(z.string()),
});
export type ActionAssignee = z.infer<typeof actionAssigneeSchema>;

// --- Notifications internes (D-021 : événements seulement, ni e-mail ni SMS) -------------
export const NOTIFICATION_TYPES = [
  'ACTION_ASSIGNED',
  'ACTION_REMINDER',
  'ACTION_ESCALATED',
  'COUNTER_VERIFICATION_ASSIGNED',
  'DISCREPANCY_HIGH',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const notificationSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  title: z.string(),
  message: z.string(),
  relatedEntityType: z.string().nullable(),
  relatedEntityId: z.string().nullable(),
  /** Lien relatif vers l'écran concerné (web), null si aucun. */
  link: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type NotificationView = z.infer<typeof notificationSchema>;

export const notificationListQuerySchema = paginationQuerySchema.extend({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

// --- Alertes calculées à la lecture (§4.20, D-021) ----------------------------------------
export const ALERT_CODES = [
  'OVERDUE_ACTIONS',
  'COUNTER_VISITS_TO_DO',
  'LATE_MISSIONS',
  'UNTRANSMITTED_REPORTS',
  'PROMISES_DUE_SOON',
] as const;
export type AlertCode = (typeof ALERT_CODES)[number];

export const ALERT_LABELS: Record<AlertCode, string> = {
  OVERDUE_ACTIONS: 'Actions échues',
  COUNTER_VISITS_TO_DO: 'Contre-visites à réaliser',
  LATE_MISSIONS: 'Missions en retard',
  UNTRANSMITTED_REPORTS: 'Rapports non transmis',
  PROMISES_DUE_SOON: 'Promesses proches de l’échéance',
};

export const alertSchema = z.object({
  code: z.enum(ALERT_CODES),
  label: z.string(),
  /** null : source non encore disponible (« DONNÉES NON DISPONIBLES », règle 8). */
  count: z.number().nullable(),
  link: z.string().nullable(),
});
export const alertsResponseSchema = z.object({
  items: z.array(alertSchema),
  computedAt: z.string(),
});
export type AlertsResponse = z.infer<typeof alertsResponseSchema>;
