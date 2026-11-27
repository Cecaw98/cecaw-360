import { describe, expect, it } from 'vitest';
import { MISSION_STATUSES } from '../enums/index';
import {
  MISSION_TRANSITIONS,
  TERMINAL_MISSION_STATUSES,
  allowedMissionActions,
  checkMissionTransition,
  isMissionLate,
} from './mission';

describe('Cycle de vie des missions (D-003)', () => {
  it('ne référence que des statuts connus', () => {
    for (const tr of MISSION_TRANSITIONS) {
      expect(MISSION_STATUSES).toContain(tr.from);
      expect(MISSION_STATUSES).toContain(tr.to);
    }
  });

  it('ne permet aucune transition depuis un statut final', () => {
    for (const status of TERMINAL_MISSION_STATUSES) {
      expect(allowedMissionActions(status)).toEqual([]);
    }
  });

  it('accepte le parcours nominal planifié → clôturé', () => {
    const path = [
      { from: 'DRAFT', action: 'plan' },
      { from: 'PLANNED', action: 'assign' },
      { from: 'ASSIGNED', action: 'start' },
      { from: 'IN_PROGRESS', action: 'submit_report' },
      { from: 'REPORT_SUBMITTED', action: 'close' },
    ] as const;
    for (const step of path) {
      expect(checkMissionTransition(step).ok).toBe(true);
    }
  });

  it("refuse d'annuler une mission commencée", () => {
    const r = checkMissionTransition({ from: 'IN_PROGRESS', action: 'cancel', reason: 'x' });
    expect(r).toMatchObject({ ok: false, code: 'ILLEGAL_TRANSITION' });
  });

  it('refuse de clôturer une mission sans rapport soumis', () => {
    expect(checkMissionTransition({ from: 'ASSIGNED', action: 'close' }).ok).toBe(false);
  });

  it.each(['postpone', 'cancel'] as const)('exige un motif pour « %s »', (action) => {
    expect(checkMissionTransition({ from: 'PLANNED', action })).toMatchObject({
      ok: false,
      code: 'REASON_REQUIRED',
    });
    expect(checkMissionTransition({ from: 'PLANNED', action, reason: '   ' })).toMatchObject({
      ok: false,
      code: 'REASON_REQUIRED',
    });
    expect(checkMissionTransition({ from: 'PLANNED', action, reason: 'Client absent' }).ok).toBe(
      true,
    );
  });

  it('exige un motif pour une réaffectation', () => {
    expect(checkMissionTransition({ from: 'ASSIGNED', action: 'reassign' }).ok).toBe(false);
    expect(
      checkMissionTransition({ from: 'ASSIGNED', action: 'reassign', reason: 'Agent en congé' }).ok,
    ).toBe(true);
  });

  it('signale le démarrage direct d’une mission déclarée comme soumis à autorisation', () => {
    const r = checkMissionTransition({ from: 'DECLARED', action: 'start' });
    expect(r.ok && r.transition.requiresSpontaneousAuthorization).toBe(true);
  });

  it('calcule le retard sans en faire un statut', () => {
    const now = new Date('2026-12-17T12:00:00Z');
    const past = new Date('2026-12-17T10:00:00Z');
    expect(isMissionLate({ status: 'ASSIGNED', scheduledEndAt: past }, now)).toBe(true);
    expect(isMissionLate({ status: 'REPORT_SUBMITTED', scheduledEndAt: past }, now)).toBe(false);
    expect(isMissionLate({ status: 'CANCELLED', scheduledEndAt: past }, now)).toBe(false);
    expect(isMissionLate({ status: 'ASSIGNED', scheduledEndAt: null }, now)).toBe(false);
  });
});
