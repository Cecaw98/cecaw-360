// Instantané figé d'un rapport soumis (§4.18). L'empreinte SHA-256 est calculée sur la
// sérialisation canonique de cet objet : l'API, le seed et toute vérification ultérieure
// DOIVENT utiliser ces fonctions, sans quoi une empreinte ne serait plus vérifiable.
import type { GpsCoherenceStatus } from '../enums/index';

/** Sérialisation JSON canonique : clés triées, `undefined` ignoré, dates en ISO. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export interface SnapshotInput {
  reportId: string;
  missionId: string;
  missionReference: string;
  authorId: string;
  formCode: string;
  formVersion: number;
  payload: Record<string, unknown>;
  visitStartedAtDevice: Date | null;
  visitEndedAtDevice: Date | null;
  startedAtDevice: Date | null;
  recordedAtDevice: Date;
  receivedAtServer: Date;
  checkIn: [number, number, number | null] | null;
  checkOut: [number, number, number | null] | null;
  coherence: { status: GpsCoherenceStatus; distanceMeters: number | null };
}

export function buildReportSnapshot(i: SnapshotInput) {
  return {
    reportId: i.reportId,
    missionId: i.missionId,
    missionReference: i.missionReference,
    authorId: i.authorId,
    form: { code: i.formCode, version: i.formVersion },
    payload: i.payload,
    timestamps: {
      visitStartedAtDevice: iso(i.visitStartedAtDevice),
      visitEndedAtDevice: iso(i.visitEndedAtDevice),
      startedAtDevice: iso(i.startedAtDevice),
      recordedAtDevice: i.recordedAtDevice.toISOString(),
      receivedAtServer: i.receivedAtServer.toISOString(),
    },
    captures: { checkIn: i.checkIn, checkOut: i.checkOut },
    coherence: i.coherence,
  };
}
