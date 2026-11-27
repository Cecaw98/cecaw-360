import { apiErrorSchema } from '@cecaw/shared';

/** Réponses d'erreur structurées documentées dans OpenAPI. */
export function errorResponses<const S extends number[]>(...statuses: S) {
  return Object.fromEntries(statuses.map((s) => [s, apiErrorSchema])) as Record<
    S[number],
    typeof apiErrorSchema
  >;
}
