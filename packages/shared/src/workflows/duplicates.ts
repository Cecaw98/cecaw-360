// Détection des missions potentiellement redondantes (F-005, D-010).
// Alerte de coordination NON bloquante : même cible, mission non annulée, débuts prévus à
// moins de `windowDays` jours l'un de l'autre.
import type { MissionStatus } from '../enums/index';

export const DUPLICATE_IGNORED_STATUSES: readonly MissionStatus[] = ['CANCELLED', 'DRAFT'];

export function duplicateWindow(start: Date, windowDays: number): { from: Date; to: Date } {
  const ms = windowDays * 86_400_000;
  return { from: new Date(start.getTime() - ms), to: new Date(start.getTime() + ms) };
}

export function isPotentialDuplicate(
  candidate: { targetType: string; targetId: string; scheduledStartAt: Date },
  existing: {
    targetType: string;
    targetId: string;
    scheduledStartAt: Date | null;
    status: MissionStatus;
  },
  windowDays: number,
): boolean {
  if (existing.targetType !== candidate.targetType || existing.targetId !== candidate.targetId)
    return false;
  if (DUPLICATE_IGNORED_STATUSES.includes(existing.status) || !existing.scheduledStartAt)
    return false;
  return (
    Math.abs(existing.scheduledStartAt.getTime() - candidate.scheduledStartAt.getTime()) <=
    windowDays * 86_400_000
  );
}
