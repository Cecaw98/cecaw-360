export type SupervisionStopOutcome = 'CHECKED' | 'ABSENT' | null;

export function supervisionFormVersionForTargetCount(targetCount: number): 2 | 3 {
  if (!Number.isInteger(targetCount) || targetCount < 0)
    throw new RangeError('Le nombre de clients ciblés doit être un entier positif ou nul.');
  return targetCount === 0 ? 2 : 3;
}

export interface SupervisionCoverage {
  clientsTargeted: number;
  clientsChecked: number;
  clientsAbsent: number;
  clientsNotVisited: number;
}

export function isSupervisionStopOutcome(value: unknown): value is SupervisionStopOutcome {
  return value === null || value === 'CHECKED' || value === 'ABSENT';
}

export function summarizeSupervisionCoverage(
  outcomes: readonly SupervisionStopOutcome[],
): SupervisionCoverage {
  return outcomes.reduce<SupervisionCoverage>(
    (counts, outcome) => {
      counts.clientsTargeted += 1;
      if (outcome === 'CHECKED') counts.clientsChecked += 1;
      else if (outcome === 'ABSENT') counts.clientsAbsent += 1;
      else counts.clientsNotVisited += 1;
      return counts;
    },
    { clientsTargeted: 0, clientsChecked: 0, clientsAbsent: 0, clientsNotVisited: 0 },
  );
}
