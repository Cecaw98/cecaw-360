import { describe, expect, it } from 'vitest';
import {
  COMMON_VISIT_FIELDS,
  CONTROLLED_SECTION,
  counterVerificationForm,
  getForm,
  payloadSchema,
  resolveReportForm,
} from '../forms/index';
import { compareFindings, presenceOf } from './verification';

const CV = getForm('FORM_COUNTER_VERIFICATION', 1)!;
const RECOVERY = getForm('FORM_RECOVERY_VISIT', 1)!;
const CREDIT = getForm('FORM_CREDIT_FIELD', 1)!;

describe('Formulaire de contre-vérification composé (D-024)', () => {
  const def = counterVerificationForm(CV, RECOVERY);

  it('reprend les champs comparables avec leurs codes d’origine, sans la suite à donner', () => {
    const codes = def.fields.map((f) => f.code);
    for (const c of ['contactAttempted', 'contactEffective', 'promiseMade', 'nextRecoveryAction'])
      expect(codes).toContain(c);
    expect(codes).toContain('placeMatches');
    expect(codes).toContain('conclusion');
    // Champs communs une seule fois.
    expect(codes.filter((c) => c === 'visitOutcome')).toHaveLength(1);
    expect(new Set(codes).size).toBe(codes.length);
    expect(def.fields.find((f) => f.code === 'contactEffective')!.section).toBe(CONTROLLED_SECTION);
  });

  it('rend les points contrôlés facultatifs mais garde les champs du contrôleur obligatoires', () => {
    const minimal = {
      visitOutcome: 'DONE',
      personMet: 'CLIENT',
      observations: 'Constat du contrôleur.',
      placeMatches: 'YES',
      conclusion: 'CONFIRMED',
    };
    expect(payloadSchema(def, 'submit').safeParse(minimal).success).toBe(true);
    const { conclusion: _c, ...missing } = minimal;
    expect(payloadSchema(def, 'submit').safeParse(missing).success).toBe(false);
  });

  it('ne reprend pas les règles transverses de la saisie de l’agent', () => {
    // Contact effectif sans tentative : refusé à l'agent, constatable par le contrôleur.
    const payload = {
      visitOutcome: 'DONE',
      personMet: 'CLIENT',
      observations: 'x',
      placeMatches: 'YES',
      conclusion: 'CONFIRMED',
      contactEffective: true,
    };
    expect(payloadSchema(def, 'submit').safeParse(payload).success).toBe(true);
  });

  it('est déterministe et résolue à partir des versions figées', () => {
    expect(
      resolveReportForm({ code: CV.code, version: 1 }, { code: RECOVERY.code, version: 1 }),
    ).toEqual(def);
    expect(resolveReportForm({ code: RECOVERY.code, version: 1 })).toBe(RECOVERY);
    expect(
      resolveReportForm({ code: CV.code, version: 1 }, { code: 'INCONNU', version: 9 }),
    ).toBeUndefined();
  });

  it('s’applique à tout formulaire métier (crédit)', () => {
    const credit = counterVerificationForm(CV, CREDIT);
    expect(credit.fields.map((f) => f.code)).toContain('activityVerified');
    expect(credit.fields.length).toBeGreaterThan(CV.fields.length);
    expect(COMMON_VISIT_FIELDS.every((c) => credit.fields.some((f) => f.code === c.code))).toBe(
      true,
    );
  });
});

describe('Comparaison des constats (F-015)', () => {
  const original = {
    visitOutcome: 'DONE',
    personMet: 'CLIENT',
    observations: 'Débiteur rencontré.',
    contactAttempted: true,
    contactEffective: true,
    arrearsReason: 'ACTIVITY_DOWN',
    promiseMade: true,
    promiseAmount: '25000',
    promiseDate: '2026-12-24',
    nextRecoveryAction: 'REVISIT',
  };
  const base = {
    controlled: RECOVERY,
    original,
    originalPresence: 'ON_SITE' as const,
    verifiedPresence: 'ON_SITE' as const,
  };
  const row = (r: ReturnType<typeof compareFindings>, code: string) =>
    r.rows.find((x) => x.fieldCode === code)!;

  it('constate la concordance quand les faits sont identiques (montants sans flottant)', () => {
    const r = compareFindings({
      ...base,
      verified: { ...original, promiseAmount: '25000.00', placeMatches: 'YES' },
    });
    expect(row(r, 'promiseAmount').kind).toBe('CONCORDANT');
    expect(row(r, 'contactEffective').kind).toBe('CONCORDANT');
    expect(row(r, '__gps_presence').kind).toBe('CONCORDANT');
    expect(r.counts.DIVERGENT).toBe(0);
    expect(r.overall).toBe('CONCORDANT');
  });

  it('distingue divergent, non vérifiable et constat initial incomplet', () => {
    const r = compareFindings({
      ...base,
      original: { ...original, arrearsReason: undefined },
      verified: {
        visitOutcome: 'ABSENT',
        contactAttempted: true,
        contactEffective: true,
        arrearsReason: 'ILLNESS',
        promiseMade: false,
        placeMatches: 'UNKNOWN',
      },
      verifiedPresence: 'UNKNOWN',
    });
    expect(row(r, 'visitOutcome').kind).toBe('DIVERGENT');
    expect(row(r, 'personMet').kind).toBe('NON_VERIFIABLE');
    expect(row(r, 'arrearsReason').kind).toBe('INCOMPLET');
    expect(row(r, 'promiseMade').kind).toBe('DIVERGENT');
    // Montant affiché seulement du côté initial : sans verdict, l'écart est sur « promesse ».
    expect(row(r, 'promiseAmount').comparable).toBe(false);
    expect(row(r, 'promiseAmount').kind).toBeNull();
    expect(row(r, 'placeMatches').kind).toBe('NON_VERIFIABLE');
    expect(row(r, '__gps_presence').kind).toBe('NON_VERIFIABLE');
    expect(r.overall).toBe('DIVERGENT');
  });

  it('affiche le texte libre sans verdict et ignore la suite à donner', () => {
    const r = compareFindings({ ...base, verified: { observations: 'Autre récit.' } });
    expect(row(r, 'observations').comparable).toBe(false);
    expect(row(r, 'observations').originalDisplay).toBe('Débiteur rencontré.');
    expect(r.rows.some((x) => x.fieldCode === 'nextActions')).toBe(false);
  });

  it('qualifie la présence d’après la distance, jamais comme une fraude', () => {
    expect(presenceOf(null, 150)).toBe('UNKNOWN');
    expect(presenceOf(150, 150)).toBe('ON_SITE');
    expect(presenceOf(151, 150)).toBe('OFF_SITE');
    const r = compareFindings({
      ...base,
      verified: original,
      originalPresence: 'OFF_SITE',
      verifiedPresence: 'ON_SITE',
    });
    const gps = row(r, '__gps_presence');
    expect(gps.kind).toBe('DIVERGENT');
    expect(`${gps.originalDisplay} ${gps.verifiedDisplay}`).not.toMatch(/fraude/i);
    const incomplete = compareFindings({
      ...base,
      verified: original,
      originalPresence: 'UNKNOWN',
    });
    expect(row(incomplete, '__gps_presence').kind).toBe('INCOMPLET');
  });
});
