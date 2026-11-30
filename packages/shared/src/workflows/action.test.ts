import { describe, expect, it } from 'vitest';
import {
  actionFromReport,
  allowedActionTransitions,
  checkActionTransition,
  completedOnTime,
  effectiveActionStatus,
  isActionOverdue,
  retainedCompletionTime,
} from './action';

const now = new Date('2026-12-10T10:00:00Z');

describe('Cycle de vie des actions (§4.20)', () => {
  it('n’autorise que les transitions prévues', () => {
    expect(allowedActionTransitions('OPEN')).toEqual(
      expect.arrayContaining(['start', 'complete', 'close', 'remind', 'escalate']),
    );
    expect(allowedActionTransitions('OPEN')).not.toContain('verify');
    expect(allowedActionTransitions('COMPLETED')).toEqual(['verify', 'reopen', 'close']);
    expect(allowedActionTransitions('CLOSED')).toEqual([]);
    expect(checkActionTransition('CLOSED', 'start').ok).toBe(false);
    const ok = checkActionTransition('IN_PROGRESS', 'complete');
    expect(ok.ok && ok.rule.requiresComment).toBe(true);
  });

  it('déduit « échue » de l’échéance sans jamais l’enregistrer (D-021)', () => {
    const past = new Date('2026-12-09T10:00:00Z');
    expect(isActionOverdue({ status: 'OPEN', dueAt: past }, now)).toBe(true);
    expect(isActionOverdue({ status: 'IN_PROGRESS', dueAt: past }, now)).toBe(true);
    expect(isActionOverdue({ status: 'COMPLETED', dueAt: past }, now)).toBe(false);
    expect(isActionOverdue({ status: 'OPEN', dueAt: '2026-12-11T00:00:00Z' }, now)).toBe(false);
    expect(effectiveActionStatus({ status: 'OPEN', dueAt: past }, now)).toBe('OVERDUE');
    expect(effectiveActionStatus({ status: 'VERIFIED', dueAt: past }, now)).toBe('VERIFIED');
  });

  it('juge le respect du délai sur la réalisation (K05, D-020)', () => {
    const dueAt = '2026-12-10T12:00:00Z';
    expect(completedOnTime({ completedAt: '2026-12-10T11:59:00Z', dueAt })).toBe(true);
    expect(completedOnTime({ completedAt: '2026-12-10T12:01:00Z', dueAt })).toBe(false);
    expect(completedOnTime({ completedAt: null, dueAt })).toBe(false);
  });

  it('retient l’heure du terminal, jamais postérieure à la réception (règle 5)', () => {
    const received = new Date('2026-12-10T10:00:00Z');
    const offline = new Date('2026-12-10T08:00:00Z');
    expect(retainedCompletionTime(offline, received)).toEqual(offline);
    const future = new Date('2026-12-10T11:00:00Z');
    expect(retainedCompletionTime(future, received)).toEqual(received);
  });
});

describe('Action issue d’un rapport (D-025)', () => {
  const recorded = new Date('2026-12-10T09:00:00Z');

  it('reprend la prochaine action de recouvrement et l’échéance saisie (fin de journée à Douala)', () => {
    const a = actionFromReport(
      { nextRecoveryAction: 'GUARANTOR', nextActionDueDate: '2026-12-20' },
      recorded,
      7,
    )!;
    expect(a.actionType).toBe('GUARANTOR');
    expect(a.description).toBe('Contact de la caution');
    expect(a.dueAt.toISOString()).toBe('2026-12-20T22:59:00.000Z');
  });

  it('crée une suite à donner depuis le texte libre, avec l’échéance par défaut', () => {
    const a = actionFromReport({ nextActions: '  Apporter le contrat signé. ' }, recorded, 7)!;
    expect(a.actionType).toBe('FOLLOW_UP');
    expect(a.description).toBe('Apporter le contrat signé.');
    expect(a.dueAt.toISOString()).toBe('2026-12-17T09:00:00.000Z');
  });

  it('ne crée rien sans action prévue', () => {
    expect(actionFromReport({ nextRecoveryAction: 'NONE' }, recorded, 7)).toBeNull();
    expect(actionFromReport({ nextActions: '   ' }, recorded, 7)).toBeNull();
    expect(actionFromReport({}, recorded, 7)).toBeNull();
  });

  it('marque une transmission au chef d’agence en priorité haute', () => {
    expect(actionFromReport({ nextRecoveryAction: 'ESCALATE' }, recorded, 7)!.priority).toBe(
      'HIGH',
    );
  });
});
