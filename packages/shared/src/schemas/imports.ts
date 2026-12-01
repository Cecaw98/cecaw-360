// Import contrôlé des référentiels (F-024, T11, D-029) : requêtes et réponses de l'API.
import { z } from 'zod';
import { IMPORT_STATUSES, type ImportStatus } from '../enums/index';
import {
  IMPORT_ENTITY_TYPES,
  IMPORT_FORMATS,
  IMPORT_MAX_BYTES,
  IMPORT_SOURCE_SYSTEMS,
} from '../imports/contract';

export const IMPORT_STATUS_LABELS: Record<ImportStatus, string> = {
  PREVIEWED: 'Aperçu',
  RUNNING: 'En cours',
  COMPLETED: 'Terminé',
  FAILED: 'Échoué',
};

export const importRequestSchema = z.object({
  sourceSystem: z.enum(IMPORT_SOURCE_SYSTEMS),
  entityType: z.enum(IMPORT_ENTITY_TYPES),
  format: z.enum(IMPORT_FORMATS),
  /** Date d'arrêté de l'extraction (AAAA-MM-JJ), jamais future. */
  snapshotDate: z.iso.date('Date d’arrêté attendue au format AAAA-MM-JJ.'),
  filename: z.string().trim().min(1).max(200),
  content: z.string().min(1, 'Le fichier est vide.').max(IMPORT_MAX_BYTES),
});
export type ImportRequest = z.infer<typeof importRequestSchema>;

export const importRowRejectSchema = z.object({
  rowNumber: z.number().int(),
  errorCode: z.string(),
  errorMessage: z.string(),
});
export type ImportRowReject = z.infer<typeof importRowRejectSchema>;

export const importPreviewSchema = z.object({
  checksum: z.string(),
  fictitious: z.boolean(),
  totalRows: z.number().int(),
  /** Lignes qui seraient créées ou mises à jour. */
  validRows: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  rejectedRows: z.number().int(),
  /** 100 premiers rejets (numéro de ligne, code, motif). */
  rejects: z.array(importRowRejectSchema),
  /** Le même fichier a déjà été importé : l'exécution sera refusée. */
  alreadyImported: z.object({ id: z.uuid(), finishedAt: z.string().nullable() }).nullable(),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const importBatchSchema = z.object({
  id: z.uuid(),
  sourceSystem: z.string(),
  entityType: z.string(),
  filename: z.string(),
  checksum: z.string(),
  snapshotDate: z.string(),
  status: z.enum(IMPORT_STATUSES),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  importedCount: z.number().int(),
  rejectedCount: z.number().int(),
  createdBy: z.string().nullable(),
});
export type ImportBatchView = z.infer<typeof importBatchSchema>;

export const importListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const importRejectViewSchema = importRowRejectSchema.extend({
  id: z.uuid(),
  payload: z.record(z.string(), z.unknown()).nullable(),
});
export type ImportRejectView = z.infer<typeof importRejectViewSchema>;
