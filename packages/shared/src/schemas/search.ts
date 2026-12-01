// Recherche transversale (F-021, T10, D-028) : missions, personnes (clients et prospects),
// lieux et actions. Chaque catégorie suit les droits de la liste correspondante.
import { z } from 'zod';

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_PER_CATEGORY = 10;

export const SEARCH_CATEGORIES = [
  'missions',
  'clients',
  'prospects',
  'locations',
  'actions',
] as const;
export type SearchCategory = (typeof SEARCH_CATEGORIES)[number];

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(SEARCH_MIN_LENGTH, `Saisissez au moins ${SEARCH_MIN_LENGTH} caractères.`)
    .max(100, 'Recherche limitée à 100 caractères.'),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const searchHitSchema = z.object({
  id: z.uuid(),
  /** Référence ou libellé principal. */
  label: z.string(),
  /** Précision affichée sous le libellé (statut, propriétaire, échéance…). */
  detail: z.string(),
  agency: z.string(),
  /** Référence métier (mission, prospect, action), pour un lien filtré. */
  reference: z.string().nullable(),
  /** Propriétaire d'un lieu : le lien mène à sa fiche. */
  owner: z
    .object({ type: z.enum(['CLIENT', 'PROSPECT']), id: z.uuid(), label: z.string() })
    .nullable(),
});
export type SearchHit = z.infer<typeof searchHitSchema>;

export const searchCategoryResultSchema = z.object({
  category: z.enum(SEARCH_CATEGORIES),
  /** Nombre de résultats dans le périmètre (au plus SEARCH_MAX_PER_CATEGORY affichés). */
  total: z.number().int(),
  items: z.array(searchHitSchema),
});
export type SearchCategoryResult = z.infer<typeof searchCategoryResultSchema>;

export const searchResultSchema = z.object({
  q: z.string(),
  /** Catégories autorisées pour l'utilisateur ; les autres sont absentes, pas vides. */
  categories: z.array(searchCategoryResultSchema),
});
export type SearchResult = z.infer<typeof searchResultSchema>;
