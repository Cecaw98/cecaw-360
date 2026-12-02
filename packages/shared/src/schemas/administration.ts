import { z } from 'zod';
import { THRESHOLD_CODES } from '../constants/index';
import { paginationQuerySchema } from './common';
export const PROJECT_TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'BLOCKED', 'DONE'] as const;
export const PROJECT_TASK_LABELS = {
  TODO: 'À faire',
  IN_PROGRESS: 'En cours',
  REVIEW: 'À valider',
  BLOCKED: 'Bloqué',
  DONE: 'Terminé',
} as const;
export const thresholdUpdateSchema = z
  .object({
    value: z.number().int().min(1).max(1_000_000),
    expectedValue: z.number().int(),
    expectedRevision: z.number().int().min(0),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict();
export const thresholdSettingSchema = z.object({
  code: z.enum(THRESHOLD_CODES),
  label: z.string(),
  unit: z.enum(['minutes', 'mètres', 'jours']),
  defaultValue: z.number().int(),
  value: z.number().int(),
  provisional: z.boolean(),
  decision: z.string(),
  revision: z.number().int(),
  min: z.number().int(),
  max: z.number().int(),
  category: z.string(),
});
export type ThresholdSettingView = z.infer<typeof thresholdSettingSchema>;
export const thresholdParamSchema = z.object({ code: z.enum(THRESHOLD_CODES) });
export const projectTaskCreateSchema = z
  .object({
    module: z.string().trim().min(1).max(80).optional(),
    platforms: z
      .array(z.enum(['WEB', 'MOBILE', 'API', 'TRANSVERSE']))
      .min(1)
      .max(4)
      .refine((v) => new Set(v).size === v.length)
      .optional(),
    tags: z.array(z.string().trim().min(1).max(30)).max(8).optional(),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(5000).default(''),
    ownerLabel: z.string().trim().max(120).default(''),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
    dueDate: z.iso.date().nullable().default(null),
    idempotencyKey: z.uuid(),
  })
  .strict();
export const projectTaskUpdateSchema = z
  .object({
    module: projectTaskCreateSchema.shape.module,
    platforms: projectTaskCreateSchema.shape.platforms,
    tags: projectTaskCreateSchema.shape.tags,
    title: projectTaskCreateSchema.shape.title.optional(),
    description: projectTaskCreateSchema.shape.description.removeDefault().optional(),
    ownerLabel: projectTaskCreateSchema.shape.ownerLabel.removeDefault().optional(),
    priority: projectTaskCreateSchema.shape.priority.removeDefault().optional(),
    dueDate: projectTaskCreateSchema.shape.dueDate.removeDefault().optional(),
    status: z.enum(PROJECT_TASK_STATUSES).optional(),
    revision: z.number().int().min(1),
    reason: z.string().trim().min(3).max(1000),
  })
  .strict()
  .refine(
    (v) =>
      [
        'title',
        'description',
        'ownerLabel',
        'priority',
        'dueDate',
        'status',
        'module',
        'platforms',
        'tags',
      ].some((k) => k in v),
    { message: 'Aucune modification.' },
  );
export const projectTaskQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PROJECT_TASK_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  module: z.string().max(80).optional(),
  platform: z.enum(['WEB', 'MOBILE', 'API', 'TRANSVERSE']).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
});
export const projectTaskSchema = z.object({
  module: z.string(),
  platforms: z.array(z.enum(['WEB', 'MOBILE', 'API', 'TRANSVERSE'])),
  tags: z.array(z.string()),
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  ownerLabel: z.string(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  status: z.enum(PROJECT_TASK_STATUSES),
  dueDate: z.string().nullable(),
  revision: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectTask = z.infer<typeof projectTaskSchema>;
export type ProjectTaskCreate = z.infer<typeof projectTaskCreateSchema>;
export type ProjectTaskUpdate = z.infer<typeof projectTaskUpdateSchema>;
export type ThresholdUpdate = z.infer<typeof thresholdUpdateSchema>;

export const projectBoardStatsSchema = z.object({
  total: z.number(),
  done: z.number(),
  working: z.number(),
  blocked: z.number(),
  urgentOutstanding: z.number(),
  progress: z.number().nullable(),
  modules: z.array(z.object({ name: z.string(), total: z.number(), done: z.number() })),
});
export type ProjectBoardStats = z.infer<typeof projectBoardStatsSchema>;
export type ProjectTaskQuery = z.infer<typeof projectTaskQuerySchema>;
