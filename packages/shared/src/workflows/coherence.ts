// Cohérence GPS et temporelle d'un rapport (§4.11, §4.12, D-015).
// - GPS ponctuel uniquement : on évalue des captures (arrivée, départ), jamais un suivi.
// - Le lieu de référence et la position du téléphone sont deux informations distinctes.
// - Le résultat est un statut d'examen accompagné d'explications ; JAMAIS une qualification de fraude.
import type { GpsCoherenceStatus } from '../enums/index';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface GpsCapture extends GeoPoint {
  accuracyMeters: number;
}

const EARTH_RADIUS_M = 6_371_008.8;

/** Distance orthodromique (formule de Haversine), en mètres. */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface CoherenceInput {
  /** Lieu de référence de la cible ; `verified` = statut VERIFIED. */
  reference: (GeoPoint & { verified: boolean }) | null;
  /** Captures ponctuelles disponibles (arrivée, départ). */
  captures: GpsCapture[];
  /** Fin de visite selon le terminal (check-out). */
  visitEndedAtDevice: Date | null;
  /** Début de visite selon le terminal (check-in). */
  visitStartedAtDevice: Date | null;
  /** Heure de saisie du rapport selon le terminal. */
  recordedAtDevice: Date | null;
  /** Heure de réception par le serveur. */
  receivedAtServer: Date;
  thresholds: {
    maxDistanceMeters: number;
    maxAccuracyMeters: number;
    maxReportDelayMinutes: number;
  };
}

export interface CoherenceResult {
  status: GpsCoherenceStatus;
  /** Explications lisibles par l'encadrement (français), dans l'ordre d'importance. */
  explanations: string[];
  distanceMeters: number | null;
  /** Meilleure précision disponible parmi les captures. */
  bestAccuracyMeters: number | null;
  reportDelayMinutes: number | null;
}

/** Tolérance d'horloge : au-delà, l'heure du terminal est signalée comme incohérente. */
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60_000;

export function evaluateCoherence(input: CoherenceInput): CoherenceResult {
  const { thresholds: t } = input;
  const explanations: string[] = [];
  const flags = new Set<GpsCoherenceStatus>();

  // 1. Horodatages : l'heure du terminal n'est pas une preuve absolue (§4.11).
  const deviceTimes = [
    input.visitStartedAtDevice,
    input.visitEndedAtDevice,
    input.recordedAtDevice,
  ].filter((d): d is Date => d !== null);
  if (
    deviceTimes.some(
      (d) => d.getTime() > input.receivedAtServer.getTime() + CLOCK_SKEW_TOLERANCE_MS,
    )
  ) {
    flags.add('REQUIRES_REVIEW');
    explanations.push(
      'Heure du terminal postérieure à la réception par le serveur : horloge du téléphone à vérifier.',
    );
  }
  if (
    input.visitStartedAtDevice &&
    input.visitEndedAtDevice &&
    input.visitEndedAtDevice.getTime() < input.visitStartedAtDevice.getTime()
  ) {
    flags.add('REQUIRES_REVIEW');
    explanations.push(
      'Fin de visite antérieure au début selon le terminal : horodatages incohérents.',
    );
  }

  // 2. Position ponctuelle.
  const best = input.captures.reduce<GpsCapture | null>(
    (acc, c) => (acc === null || c.accuracyMeters < acc.accuracyMeters ? c : acc),
    null,
  );
  let distanceMeters: number | null = null;
  if (!best) {
    flags.add('GPS_UNAVAILABLE');
    explanations.push('Aucune position GPS n’a été capturée pendant la visite.');
  } else if (best.accuracyMeters > t.maxAccuracyMeters) {
    flags.add('GPS_INACCURATE');
    explanations.push(
      `Précision GPS insuffisante : ${Math.round(best.accuracyMeters)} m (seuil provisoire : ${t.maxAccuracyMeters} m).`,
    );
  } else if (!input.reference || !input.reference.verified) {
    flags.add('REFERENCE_UNVERIFIED');
    explanations.push(
      input.reference
        ? 'Le lieu de référence n’est pas encore vérifié : la distance n’est pas calculée.'
        : 'Aucun lieu de référence connu pour la cible : la distance n’est pas calculée.',
    );
  } else {
    distanceMeters = Math.round(haversineMeters(best, input.reference));
    if (distanceMeters > t.maxDistanceMeters) {
      flags.add('OFF_SITE_REVIEW');
      explanations.push(
        `Position à ${distanceMeters} m du lieu de référence (seuil provisoire : ${t.maxDistanceMeters} m) : à examiner, ce n’est pas un constat de fraude.`,
      );
    } else {
      explanations.push(`Position à ${distanceMeters} m du lieu de référence vérifié.`);
    }
  }

  // 3. Délai de saisie : fin de visite -> saisie du rapport (K10).
  let reportDelayMinutes: number | null = null;
  if (input.visitEndedAtDevice && input.recordedAtDevice) {
    reportDelayMinutes = Math.round(
      (input.recordedAtDevice.getTime() - input.visitEndedAtDevice.getTime()) / 60_000,
    );
    if (reportDelayMinutes > t.maxReportDelayMinutes) {
      flags.add('LATE_REPORT');
      explanations.push(
        `Rapport saisi ${reportDelayMinutes} min après la fin de visite (seuil provisoire : ${t.maxReportDelayMinutes} min).`,
      );
    }
  }

  const ORDER: GpsCoherenceStatus[] = [
    'REQUIRES_REVIEW',
    'GPS_UNAVAILABLE',
    'GPS_INACCURATE',
    'REFERENCE_UNVERIFIED',
    'OFF_SITE_REVIEW',
    'LATE_REPORT',
  ];
  const status = ORDER.find((s) => flags.has(s)) ?? 'ON_SITE_COHERENT';
  if (status === 'ON_SITE_COHERENT')
    explanations.push('Saisie sur place cohérente (position et délai).');

  return {
    status,
    explanations,
    distanceMeters,
    bestAccuracyMeters: best ? Math.round(best.accuracyMeters) : null,
    reportDelayMinutes,
  };
}

export const COHERENCE_LABELS: Record<GpsCoherenceStatus, string> = {
  ON_SITE_COHERENT: 'Sur place, cohérent',
  OFF_SITE_REVIEW: 'Hors lieu, à examiner',
  LATE_REPORT: 'Rapport tardif',
  GPS_UNAVAILABLE: 'GPS indisponible',
  GPS_INACCURATE: 'GPS imprécis',
  REFERENCE_UNVERIFIED: 'Lieu de référence non vérifié',
  REQUIRES_REVIEW: 'À examiner (horodatage)',
};
