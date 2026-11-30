// Actions de suivi (§4.20, F-016, F-017, D-021, D-025) — source unique de vérité.
// - Statuts ENREGISTRÉS : OPEN, IN_PROGRESS, COMPLETED, VERIFIED, CLOSED.
// - « Échue » (OVERDUE) n'est jamais enregistrée : elle est déduite de l'échéance à la lecture.
// - La vérification est faite par un tiers (jamais par le responsable de l'action).
import type { ActionStatus, MissionPriority } from '../enums/index';
import { doualaLocalToIso } from '../utils/dates';

export const STORED_ACTION_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'COMPLETED',
  'VERIFIED',
  'CLOSED',
] as const satisfies readonly ActionStatus[];
export type StoredActionStatus = (typeof STORED_ACTION_STATUSES)[number];

export const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  OPEN: 'Ouverte',
  IN_PROGRESS: 'En cours',
  COMPLETED: 'Réalisée',
  VERIFIED: 'Vérifiée',
  CLOSED: 'Clôturée',
  OVERDUE: 'Échue',
};

/** Types d'action (liste fermée, libellés en français). */
export const ACTION_TYPES = [
  'FOLLOW_UP',
  'REVISIT',
  'CALL',
  'GUARANTOR',
  'ESCALATE',
  'DOCUMENT',
  'CORRECTIVE',
  'OTHER',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  FOLLOW_UP: 'Suite à donner',
  REVISIT: 'Nouvelle visite',
  CALL: 'Relance téléphonique',
  GUARANTOR: 'Contact de la caution',
  ESCALATE: 'Transmission au chef d’agence',
  DOCUMENT: 'Collecte de justificatif',
  CORRECTIVE: 'Action corrective',
  OTHER: 'Autre',
};

export const ACTION_EVENT_KINDS = [
  'CREATED',
  'STARTED',
  'COMPLETED',
  'VERIFIED',
  'REOPENED',
  'CLOSED',
  'REASSIGNED',
  'RESCHEDULED',
  'REMINDED',
  'ESCALATED',
  'UPDATED',
] as const;
export type ActionEventKind = (typeof ACTION_EVENT_KINDS)[number];

export const ACTION_EVENT_LABELS: Record<ActionEventKind, string> = {
  CREATED: 'Création',
  STARTED: 'Démarrage',
  COMPLETED: 'Réalisation déclarée',
  VERIFIED: 'Vérification',
  REOPENED: 'Réouverture',
  CLOSED: 'Clôture',
  REASSIGNED: 'Réaffectation',
  RESCHEDULED: 'Nouvelle échéance',
  REMINDED: 'Relance',
  ESCALATED: 'Escalade',
  UPDATED: 'Modification',
};

export const ACTION_TRANSITIONS = [
  'start',
  'complete',
  'verify',
  'reopen',
  'close',
  'remind',
  'escalate',
] as const;
export type ActionTransition = (typeof ACTION_TRANSITIONS)[number];

interface TransitionRule {
  from: readonly StoredActionStatus[];
  /** null : la transition ne change pas le statut (relance, escalade). */
  to: StoredActionStatus | null;
  kind: ActionEventKind;
  /** Motif / compte rendu obligatoire. */
  requiresComment: boolean;
  /** Qui : le responsable de l'action, ou l'encadrement (permission action:verify / update). */
  actor: 'assignee' | 'verifier' | 'manager' | 'assignee_or_manager';
}

const OPEN_STATES = ['OPEN', 'IN_PROGRESS'] as const;

export const ACTION_RULES: Readonly<Record<ActionTransition, TransitionRule>> = Object.freeze({
  start: {
    from: ['OPEN'],
    to: 'IN_PROGRESS',
    kind: 'STARTED',
    requiresComment: false,
    actor: 'assignee',
  },
  complete: {
    from: OPEN_STATES,
    to: 'COMPLETED',
    kind: 'COMPLETED',
    requiresComment: true,
    actor: 'assignee',
  },
  verify: {
    from: ['COMPLETED'],
    to: 'VERIFIED',
    kind: 'VERIFIED',
    requiresComment: false,
    actor: 'verifier',
  },
  reopen: {
    from: ['COMPLETED', 'VERIFIED'],
    to: 'IN_PROGRESS',
    kind: 'REOPENED',
    requiresComment: true,
    actor: 'verifier',
  },
  // Clôture : après vérification, ou sans objet (motif obligatoire) par l'encadrement.
  close: {
    from: ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED'],
    to: 'CLOSED',
    kind: 'CLOSED',
    requiresComment: true,
    actor: 'manager',
  },
  remind: {
    from: OPEN_STATES,
    to: null,
    kind: 'REMINDED',
    requiresComment: false,
    actor: 'manager',
  },
  escalate: {
    from: OPEN_STATES,
    to: null,
    kind: 'ESCALATED',
    requiresComment: true,
    actor: 'assignee_or_manager',
  },
});

export type ActionTransitionCheck =
  { ok: true; rule: TransitionRule } | { ok: false; message: string };

export function checkActionTransition(
  from: StoredActionStatus,
  transition: ActionTransition,
): ActionTransitionCheck {
  const rule = ACTION_RULES[transition];
  if (!rule.from.includes(from))
    return {
      ok: false,
      message: `Action impossible : l’action est « ${ACTION_STATUS_LABELS[from].toLowerCase()} ».`,
    };
  return { ok: true, rule };
}

export function allowedActionTransitions(status: StoredActionStatus): ActionTransition[] {
  return ACTION_TRANSITIONS.filter((t) => ACTION_RULES[t].from.includes(status));
}

/** Échue : échéance dépassée et action ni réalisée, ni vérifiée, ni clôturée (D-021). */
export function isActionOverdue(a: { status: string; dueAt: Date | string }, now: Date): boolean {
  return (
    (a.status === 'OPEN' || a.status === 'IN_PROGRESS') &&
    new Date(a.dueAt).getTime() < now.getTime()
  );
}

/** Statut affiché : le statut enregistré, ou OVERDUE s'il est déduit de l'échéance. */
export function effectiveActionStatus(
  a: { status: string; dueAt: Date | string },
  now: Date,
): ActionStatus {
  return isActionOverdue(a, now) ? 'OVERDUE' : (a.status as ActionStatus);
}

/** Réalisée dans les délais (K05, D-020) : terminée au plus tard à l'échéance. */
export function completedOnTime(a: { completedAt: Date | string | null; dueAt: Date | string }) {
  return !!a.completedAt && new Date(a.completedAt).getTime() <= new Date(a.dueAt).getTime();
}

/**
 * Heure de réalisation retenue : celle du terminal (saisie hors connexion possible), jamais
 * postérieure à la réception par le serveur (tolérance d'horloge de 5 minutes), règle 5.
 */
export function retainedCompletionTime(device: Date, receivedAt: Date): Date {
  const limit = receivedAt.getTime() + 5 * 60_000;
  return device.getTime() > limit ? receivedAt : device;
}

// --------------------------------------------------------------------------------------------
// Action issue d'un rapport soumis (D-025)
// --------------------------------------------------------------------------------------------

const RECOVERY_NEXT_ACTION: Record<string, ActionType> = {
  REVISIT: 'REVISIT',
  CALL: 'CALL',
  GUARANTOR: 'GUARANTOR',
  ESCALATE: 'ESCALATE',
};

export interface ReportActionProposal {
  actionType: ActionType;
  description: string;
  dueAt: Date;
  priority: MissionPriority;
}

/**
 * Action à créer à partir des champs « Actions à poursuivre », « Échéance de l'action » et, en
 * recouvrement, « Prochaine action ». null si le rapport n'en prévoit aucune.
 */
export function actionFromReport(
  payload: Record<string, unknown>,
  recordedAt: Date,
  defaultDueDays: number,
): ReportActionProposal | null {
  const text = typeof payload.nextActions === 'string' ? payload.nextActions.trim() : '';
  const next = typeof payload.nextRecoveryAction === 'string' ? payload.nextRecoveryAction : '';
  const type = RECOVERY_NEXT_ACTION[next];
  if (!text && !type) return null;
  const actionType: ActionType = type ?? 'FOLLOW_UP';
  const date =
    typeof payload.nextActionDueDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.nextActionDueDate)
      ? payload.nextActionDueDate
      : null;
  // Échéance saisie : fin de journée à Douala ; sinon délai par défaut (provisoire).
  const dueAt = date
    ? new Date(doualaLocalToIso(date, '23:59'))
    : new Date(recordedAt.getTime() + defaultDueDays * 86_400_000);
  return {
    actionType,
    description: text || ACTION_TYPE_LABELS[actionType],
    dueAt,
    priority: actionType === 'ESCALATE' ? 'HIGH' : 'NORMAL',
  };
}
