// Cycle de vie des missions — source unique de vérité (§4.4, décision D-003).
// L'API refuse toute transition absente de cette table (HTTP 409).
import type { MissionStatus } from '../enums/index';

export const MISSION_TRANSITION_ACTIONS = [
  'plan',
  'assign',
  'reassign',
  'accept',
  'start',
  'submit_report',
  'close',
  'postpone',
  'reschedule',
  'cancel',
] as const;
export type MissionTransitionAction = (typeof MISSION_TRANSITION_ACTIONS)[number];

export interface MissionTransition {
  from: MissionStatus;
  to: MissionStatus;
  action: MissionTransitionAction;
  /** Motif obligatoire (D-003 : report, annulation, réaffectation). */
  requiresReason: boolean;
  /**
   * Démarrage direct d'une mission déclarée : n'est permis que si le type de mission
   * et le profil l'autorisent sans validation préalable (contrôlé par l'API).
   */
  requiresSpontaneousAuthorization?: boolean;
}

const t = (
  from: MissionStatus,
  to: MissionStatus,
  action: MissionTransitionAction,
  extra: Partial<Omit<MissionTransition, 'from' | 'to' | 'action'>> = {},
): MissionTransition => ({
  from,
  to,
  action,
  requiresReason: action === 'postpone' || action === 'cancel' || action === 'reassign',
  ...extra,
});

export const MISSION_TRANSITIONS: readonly MissionTransition[] = Object.freeze([
  t('DRAFT', 'PLANNED', 'plan'),
  t('DRAFT', 'CANCELLED', 'cancel'),

  t('PLANNED', 'ASSIGNED', 'assign'),
  t('PLANNED', 'POSTPONED', 'postpone'),
  t('PLANNED', 'CANCELLED', 'cancel'),

  t('DECLARED', 'IN_PROGRESS', 'start', { requiresSpontaneousAuthorization: true }),
  t('DECLARED', 'ASSIGNED', 'assign'),
  t('DECLARED', 'CANCELLED', 'cancel'),

  t('ASSIGNED', 'ACCEPTED', 'accept'),
  t('ASSIGNED', 'IN_PROGRESS', 'start'),
  t('ASSIGNED', 'ASSIGNED', 'reassign'),
  t('ASSIGNED', 'POSTPONED', 'postpone'),
  t('ASSIGNED', 'CANCELLED', 'cancel'),

  t('ACCEPTED', 'IN_PROGRESS', 'start'),
  t('ACCEPTED', 'ASSIGNED', 'reassign'),
  t('ACCEPTED', 'POSTPONED', 'postpone'),
  t('ACCEPTED', 'CANCELLED', 'cancel'),

  // Une mission commencée ne s'annule plus : une visite échouée produit un rapport « non réalisée ».
  t('IN_PROGRESS', 'REPORT_SUBMITTED', 'submit_report'),

  t('REPORT_SUBMITTED', 'CLOSED', 'close'),

  t('POSTPONED', 'PLANNED', 'reschedule'),
  t('POSTPONED', 'ASSIGNED', 'reschedule'),
  t('POSTPONED', 'CANCELLED', 'cancel'),
]);

export const TERMINAL_MISSION_STATUSES: readonly MissionStatus[] = ['CLOSED', 'CANCELLED'];

export function findMissionTransition(
  from: MissionStatus,
  action: MissionTransitionAction,
  to?: MissionStatus,
): MissionTransition | undefined {
  return MISSION_TRANSITIONS.find(
    (tr) => tr.from === from && tr.action === action && (to === undefined || tr.to === to),
  );
}

export function allowedMissionActions(from: MissionStatus): MissionTransitionAction[] {
  return [...new Set(MISSION_TRANSITIONS.filter((tr) => tr.from === from).map((tr) => tr.action))];
}

export type TransitionCheck =
  | { ok: true; transition: MissionTransition }
  | { ok: false; code: 'ILLEGAL_TRANSITION' | 'REASON_REQUIRED'; message: string };

/** Vérifie une transition demandée. Les messages sont destinés à l'utilisateur (français). */
export function checkMissionTransition(input: {
  from: MissionStatus;
  action: MissionTransitionAction;
  to?: MissionStatus;
  reason?: string | null;
}): TransitionCheck {
  const transition = findMissionTransition(input.from, input.action, input.to);
  if (!transition) {
    return {
      ok: false,
      code: 'ILLEGAL_TRANSITION',
      message: `Action « ${input.action} » impossible sur une mission au statut ${input.from}.`,
    };
  }
  if (transition.requiresReason && !input.reason?.trim()) {
    return {
      ok: false,
      code: 'REASON_REQUIRED',
      message: 'Un motif est obligatoire pour cette action.',
    };
  }
  return { ok: true, transition };
}

/**
 * « En retard » n'est pas un statut (D-003) : fin prévue dépassée
 * et mission encore antérieure à la soumission du rapport.
 */
export const LATE_ELIGIBLE: readonly MissionStatus[] = [
  'PLANNED',
  'DECLARED',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
];

export function isMissionLate(
  mission: { status: MissionStatus; scheduledEndAt: Date | null },
  now: Date,
): boolean {
  return (
    mission.scheduledEndAt !== null &&
    LATE_ELIGIBLE.includes(mission.status) &&
    mission.scheduledEndAt.getTime() < now.getTime()
  );
}
