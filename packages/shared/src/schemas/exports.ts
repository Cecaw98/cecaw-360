// Exports contrôlés (§4.32) : chaque export est filtré par le périmètre comme la liste
// correspondante et porte les mentions obligatoires (institution, périmètre, date de
// production, période, auteur, source).
import { z } from 'zod';

export const EXPORT_KINDS = ['planning', 'overdue-actions', 'agency-results', 'debtors'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export const EXPORT_LABELS: Record<ExportKind, string> = {
  planning: 'Planning des missions',
  'overdue-actions': 'Actions échues',
  'agency-results': 'Résultats par agence (K01 à K10)',
  debtors: 'Débiteurs et couverture',
};

const iso = z.iso.datetime({ offset: true });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const exportQuerySchema = z.object({
  from: iso.optional(),
  to: iso.optional(),
  agencyId: z.uuid().optional(),
  /** Débiteurs : situation sur la période (dont la liste « sans action », K08). */
  coverage: z.enum(['CONTACTED', 'ATTEMPT_ONLY', 'WITHOUT_ACTION', 'WITH_ACTION']).optional(),
  snapshotDate: day.optional(),
});
export type ExportQuery = z.infer<typeof exportQuerySchema>;
