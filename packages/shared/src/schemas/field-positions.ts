// Positions ponctuelles des agents sur le terrain (D-042, lot E).
// Règle 4 : jamais de suivi continu. Les positions affichées sont exclusivement les relevés
// ponctuels déjà enregistrés par l'activité (début et fin de visite, photos de preuve). Le
// « parcours » relie ces points dans l'ordre chronologique par des segments droits : ce n'est
// pas le trajet réellement emprunté, aucune position n'existant entre deux relevés.
import { z } from 'zod';
import { haversineMeters } from '../workflows/coherence';

export const FIELD_POSITION_SOURCES = [
  'VISIT_CHECK_IN',
  'VISIT_CHECK_OUT',
  'EVIDENCE_PHOTO',
] as const;
export type FieldPositionSource = (typeof FIELD_POSITION_SOURCES)[number];
export const FIELD_POSITION_SOURCE_LABELS: Record<FieldPositionSource, string> = {
  VISIT_CHECK_IN: 'Début de visite',
  VISIT_CHECK_OUT: 'Fin de visite',
  EVIDENCE_PHOTO: 'Photo de preuve',
};

/** Période maximale d'un parcours (jours) : au-delà, la carte deviendrait illisible. */
export const ITINERARY_MAX_DAYS = 31;
/** Nombre maximal de points renvoyés pour un parcours. */
export const ITINERARY_MAX_POINTS = 2000;

export const FIELD_POSITIONS_NOTICE =
  'Positions relevées ponctuellement lors de l’activité (début et fin de visite, photos). Aucun suivi continu : entre deux relevés, la position de l’agent est inconnue.';
export const ITINERARY_NOTICE =
  'Parcours reconstitué : les traits relient les relevés ponctuels dans l’ordre chronologique, en ligne droite. Ce n’est pas le chemin réellement emprunté ; les distances sont des distances à vol d’oiseau.';

const iso = z.iso.datetime({ offset: true });

export const latestPositionsQuerySchema = z.object({
  agencyId: z.uuid().optional(),
  /** Fenêtre de recherche de la dernière position (jours). */
  days: z.coerce.number().int().min(1).max(ITINERARY_MAX_DAYS).optional(),
});
export type LatestPositionsQuery = z.infer<typeof latestPositionsQuerySchema>;

export const itineraryQuerySchema = z
  .object({ agentId: z.uuid(), agencyId: z.uuid().optional(), from: iso, to: iso })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from), {
    message: 'La fin de période doit suivre son début.',
    path: ['to'],
  })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= ITINERARY_MAX_DAYS * 86_400_000, {
    message: `Période limitée à ${ITINERARY_MAX_DAYS} jours.`,
    path: ['to'],
  });
export type ItineraryQuery = z.infer<typeof itineraryQuerySchema>;

export const fieldAgentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  employeeCode: z.string(),
  agencyName: z.string().nullable(),
});

export const fieldPointSchema = z.object({
  source: z.enum(FIELD_POSITION_SOURCES),
  latitude: z.number(),
  longitude: z.number(),
  accuracyMeters: z.number().nullable(),
  /** Heure du terminal au moment du relevé. */
  recordedAtDevice: z.string(),
  /** Heure de réception par le serveur (nulle si non conservée). */
  receivedAtServer: z.string().nullable(),
  missionId: z.uuid(),
  missionReference: z.string(),
  deviceId: z.string().nullable(),
});
export type FieldPoint = z.infer<typeof fieldPointSchema>;

export const latestPositionsResponseSchema = z.object({
  notice: z.string(),
  staleAfterMinutes: z.number(),
  staleProvisional: z.boolean(),
  generatedAt: z.string(),
  items: z.array(
    z.object({
      agent: fieldAgentSchema,
      device: z
        .object({
          deviceId: z.string(),
          deviceName: z.string().nullable(),
          platform: z.string().nullable(),
          lastSeenAt: z.string().nullable(),
        })
        .nullable(),
      position: fieldPointSchema,
      ageMinutes: z.number(),
      stale: z.boolean(),
    }),
  ),
});
export type LatestPositionsResponse = z.infer<typeof latestPositionsResponseSchema>;

export const itineraryResponseSchema = z.object({
  notice: z.string(),
  agent: fieldAgentSchema,
  period: z.object({ from: z.string(), to: z.string() }),
  points: z.array(fieldPointSchema.extend({ order: z.number(), legMeters: z.number().nullable() })),
  summary: z.object({
    points: z.number(),
    visits: z.number(),
    /** Visites de la période sans position (motif conservé côté visite). */
    visitsWithoutGps: z.number(),
    straightLineMeters: z.number(),
    first: z.string().nullable(),
    last: z.string().nullable(),
    truncated: z.boolean(),
  }),
});
export type ItineraryResponse = z.infer<typeof itineraryResponseSchema>;

/**
 * Ordonne les relevés par heure du terminal et calcule les segments à vol d'oiseau entre
 * relevés consécutifs. Fonction pure : partagée par l'API et ses tests.
 */
export function buildItinerary(points: FieldPoint[]) {
  const sorted = [...points].sort(
    (a, b) =>
      Date.parse(a.recordedAtDevice) - Date.parse(b.recordedAtDevice) ||
      FIELD_POSITION_SOURCES.indexOf(a.source) - FIELD_POSITION_SOURCES.indexOf(b.source),
  );
  let total = 0;
  const out = sorted.map((p, i) => {
    const prev = sorted[i - 1];
    const leg = prev ? Math.round(haversineMeters(prev, p)) : null;
    total += leg ?? 0;
    return { ...p, order: i + 1, legMeters: leg };
  });
  return { points: out, straightLineMeters: total };
}

export const fieldAgentsResponseSchema = z.object({
  items: z.array(fieldAgentSchema),
  truncated: z.boolean(),
});
export type FieldAgentsResponse = z.infer<typeof fieldAgentsResponseSchema>;
