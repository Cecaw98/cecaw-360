import { describe, expect, it } from 'vitest';
import { MISSION_TYPES } from '../catalog/mission-types';
import { ALL_FORMS, FORM_FIELD_TYPES, getForm, payloadSchema } from './index';

const recovery = getForm('FORM_RECOVERY_VISIT', 1)!;
const valid = {
  visitOutcome: 'DONE',
  personMet: 'CLIENT',
  observations: 'Débiteur rencontré à son étal du marché.',
  contactAttempted: true,
  contactEffective: true,
  promiseMade: true,
  promiseAmount: '50000',
  promiseDate: '2026-12-24',
  nextRecoveryAction: 'REVISIT',
};

describe('Formulaires versionnés (§4.9)', () => {
  it('chaque type de mission a un formulaire v1 enregistré', () => {
    for (const t of MISSION_TYPES) expect(getForm(t.formCode, 1), t.formCode).toBeDefined();
  });

  it('codes de champ uniques et types dans la liste fermée', () => {
    for (const f of ALL_FORMS) {
      const codes = f.fields.map((x) => x.code);
      expect(new Set(codes).size, f.code).toBe(codes.length);
      for (const field of f.fields) expect(FORM_FIELD_TYPES).toContain(field.type);
    }
  });

  it('accepte un brouillon incomplet mais refuse une soumission incomplète', () => {
    expect(payloadSchema(recovery, 'draft').safeParse({ observations: 'En cours' }).success).toBe(
      true,
    );
    const r = payloadSchema(recovery, 'submit').safeParse({ observations: 'En cours' });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message)).toContain(
      '« Résultat de la visite » est obligatoire.',
    );
  });

  it('accepte une soumission complète', () => {
    expect(payloadSchema(recovery, 'submit').safeParse(valid).success).toBe(true);
  });

  it('exige montant et date seulement si une promesse est recueillie', () => {
    const noPromise = {
      ...valid,
      promiseMade: false,
      promiseAmount: undefined,
      promiseDate: undefined,
    };
    expect(payloadSchema(recovery, 'submit').safeParse(noPromise).success).toBe(true);
    expect(
      payloadSchema(recovery, 'submit').safeParse({ ...valid, promiseAmount: undefined }).success,
    ).toBe(false);
  });

  it('refuse un contact effectif sans tentative (A ⊇ C)', () => {
    const r = payloadSchema(recovery, 'submit').safeParse({ ...valid, contactAttempted: false });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe(
      'Un contact effectif suppose une tentative de contact.',
    );
  });

  it('refuse un montant flottant mal formé et un champ inconnu', () => {
    expect(
      payloadSchema(recovery, 'submit').safeParse({ ...valid, promiseAmount: '1e5' }).success,
    ).toBe(false);
    expect(payloadSchema(recovery, 'draft').safeParse({ paymentReceived: true }).success).toBe(
      false,
    );
  });
});

it('supervision v2 : contrôle la couverture et les motifs sans modifier la v1', () => {
  const code = 'FORM_MOBILE_SAVINGS_CONTROL';
  const legacy = {
    visitOutcome: 'DONE',
    personMet: 'CLIENT',
    observations: 'Contrôle',
    collectorMet: true,
    booksChecked: 3,
    discrepanciesFound: false,
  };
  expect(payloadSchema(getForm(code, 1)!, 'submit').safeParse(legacy).success).toBe(true);
  const schema = payloadSchema(getForm(code, 2)!, 'submit');
  const report = {
    ...legacy,
    commercialName: 'Agent test',
    activityZone: 'Centre',
    controlType: 'Terrain',
    documentsUsed: 'Carnets',
    portfolioTotal: 10,
    clientsTargeted: 5,
    clientsChecked: 4,
    clientsAbsent: 1,
    absenceReasons: 'Client en déplacement',
    majorFindings: 'Aucune',
    minorFindings: 'Aucune',
    commercialRecommendations: 'Poursuivre les contrôles',
    agencyRecommendations: 'Suivre les absences',
  };
  expect(schema.safeParse(report).success).toBe(true);
  for (const change of [
    { clientsChecked: 3 },
    { portfolioTotal: 4 },
    { clientsChecked: 4.5 },
    { absenceReasons: '' },
  ]) {
    expect(schema.safeParse({ ...report, ...change }).success).toBe(false);
  }
});

it('supervision v3 : distingue les absents des clients non visités et calcule les effectifs', () => {
  const definition = getForm('FORM_MOBILE_SAVINGS_CONTROL', 3)!;
  const payload = {
    visitOutcome: 'DONE',
    personMet: 'CLIENT',
    observations: 'Contrôle',
    collectorMet: true,
    booksChecked: 3,
    discrepanciesFound: false,
    commercialName: 'Agent test',
    activityZone: 'Centre',
    controlType: 'Terrain',
    documentsUsed: 'Carnets',
    portfolioTotal: 10,
    clientsTargeted: 5,
    clientsChecked: 3,
    clientsAbsent: 1,
    clientsNotVisited: 1,
    absenceReasons: 'Client en déplacement',
    majorFindings: 'Aucune',
    minorFindings: 'Aucune',
    commercialRecommendations: 'Poursuivre les contrôles',
    agencyRecommendations: 'Suivre les absences',
  };
  expect(payloadSchema(definition, 'submit').safeParse(payload).success).toBe(true);
  expect(
    payloadSchema(definition, 'submit').safeParse({ ...payload, clientsNotVisited: 0 }).success,
  ).toBe(false);
  expect(
    definition.fields
      .filter((field) =>
        ['clientsTargeted', 'clientsChecked', 'clientsAbsent', 'clientsNotVisited'].includes(
          field.code,
        ),
      )
      .every((field) => field.readOnly),
  ).toBe(true);
});
