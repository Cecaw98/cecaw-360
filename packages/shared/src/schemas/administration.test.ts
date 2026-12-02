import { describe, expect, it } from 'vitest';
import {
  projectTaskCreateSchema,
  projectTaskUpdateSchema,
  thresholdUpdateSchema,
} from './administration';
describe('contrats administration', () => {
  it('un déplacement ne réinitialise ni la date ni la priorité ou la description', () => {
    expect(
      projectTaskUpdateSchema.parse({ status: 'REVIEW', revision: 2, reason: 'Relecture' }),
    ).toEqual({ status: 'REVIEW', revision: 2, reason: 'Relecture' });
  });
  it('refuse les seuils invalides et exige un motif', () => {
    for (const value of [0, -1, 1.2, Infinity, NaN, 1000001])
      expect(
        thresholdUpdateSchema.safeParse({
          value,
          expectedValue: 150,
          expectedRevision: 0,
          reason: 'Réglage',
        }).success,
      ).toBe(false);
    expect(
      thresholdUpdateSchema.safeParse({
        value: 200,
        expectedValue: 150,
        expectedRevision: 0,
        reason: '',
      }).success,
    ).toBe(false);
  });
  it('exige une révision même lorsque la valeur attendue correspond', () => {
    expect(
      thresholdUpdateSchema.safeParse({ value: 200, expectedValue: 150, reason: 'Réglage' })
        .success,
    ).toBe(false);
    expect(
      thresholdUpdateSchema.safeParse({
        value: 200,
        expectedValue: 150,
        expectedRevision: 0,
        reason: 'Réglage',
      }).success,
    ).toBe(true);
  });
  it('crée une tâche avec une clé de rejeu et des valeurs initiales explicites', () => {
    const task = projectTaskCreateSchema.parse({
      title: 'Configurer la sauvegarde',
      idempotencyKey: 'cc3a5e16-d694-4a14-9478-fb9d6eaf4a82',
    });
    expect(task.priority).toBe('NORMAL');
    expect(task.dueDate).toBeNull();
  });
  it('refuse un statut inconnu, une révision absente ou une modification vide', () => {
    for (const value of [
      { status: 'INVALID', revision: 1, reason: 'Test' },
      { status: 'DONE', reason: 'Test' },
      { revision: 1, reason: 'Test' },
    ])
      expect(projectTaskUpdateSchema.safeParse(value).success).toBe(false);
  });
});
