// Formulaires métier v1 — PROPOSITIONS DE DÉMONSTRATION (D-018), pas des grilles officielles.
// Toute modification d'un champ = nouvelle version ; ne jamais éditer une version déjà utilisée.
import type { FormDefinition, FormField, FormOption } from './engine';

const opts = (pairs: [string, string][]): FormOption[] =>
  pairs.map(([value, label]) => ({ value, label }));

/** Champs communs à toute visite (§4.10). Codes stables, partagés par tous les formulaires. */
export const COMMON_VISIT_FIELDS: readonly FormField[] = [
  {
    code: 'visitOutcome',
    label: 'Résultat de la visite',
    type: 'select',
    required: true,
    section: 'Visite',
    options: opts([
      ['DONE', 'Visite réalisée'],
      ['PARTIAL', 'Visite partielle'],
      ['ABSENT', 'Personne absente'],
      ['REFUSED', 'Refus de recevoir'],
      ['ADDRESS_NOT_FOUND', 'Adresse introuvable'],
    ]),
  },
  {
    code: 'personMet',
    label: 'Personne rencontrée',
    type: 'select',
    required: true,
    section: 'Visite',
    options: opts([
      ['CLIENT', 'Le client / prospect lui-même'],
      ['RELATIVE', 'Un proche'],
      ['EMPLOYEE', 'Un employé'],
      ['NEIGHBOUR', 'Un voisin'],
      ['NOBODY', 'Personne'],
    ]),
  },
  {
    code: 'personMetName',
    label: 'Nom de la personne rencontrée',
    type: 'text',
    required: false,
    section: 'Visite',
  },
  {
    code: 'observations',
    label: 'Observations',
    type: 'textarea',
    required: true,
    section: 'Constats',
    help: 'Faits constatés sur place, sans appréciation sur les personnes.',
  },
  {
    code: 'nextActions',
    label: 'Actions à poursuivre',
    type: 'textarea',
    required: false,
    section: 'Suite à donner',
  },
  {
    code: 'nextActionDueDate',
    label: 'Échéance de l’action',
    type: 'date',
    required: false,
    section: 'Suite à donner',
  },
];

const YES_NO_UNKNOWN = opts([
  ['YES', 'Oui'],
  ['NO', 'Non'],
  ['UNKNOWN', 'Non vérifiable'],
]);

export const FORM_PROSPECTION_V1: FormDefinition = {
  code: 'FORM_PROSPECTION',
  version: 1,
  name: 'Visite de prospection',
  domain: 'PROSPECTION',
  fields: [
    ...COMMON_VISIT_FIELDS,
    {
      code: 'activity',
      label: 'Activité exercée',
      type: 'text',
      required: true,
      section: 'Prospect',
    },
    {
      code: 'activitySeniorityYears',
      label: 'Ancienneté de l’activité (années)',
      type: 'number',
      required: false,
      section: 'Prospect',
      min: 0,
      max: 80,
    },
    {
      code: 'needExpressed',
      label: 'Besoin exprimé',
      type: 'select',
      required: true,
      section: 'Besoin',
      options: opts([
        ['WORKING_CAPITAL', 'Crédit fonds de roulement'],
        ['EQUIPMENT', 'Crédit équipement'],
        ['SAVINGS', 'Épargne / épargne mobile'],
        ['SCHOOL', 'Crédit scolaire'],
        ['OTHER', 'Autre'],
      ]),
    },
    {
      code: 'amountConsidered',
      label: 'Montant envisagé (FCFA)',
      type: 'decimal',
      required: false,
      section: 'Besoin',
    },
    {
      code: 'interestLevel',
      label: 'Niveau d’intérêt',
      type: 'select',
      required: true,
      section: 'Qualification',
      options: opts([
        ['HOT', 'Chaud'],
        ['WARM', 'Tiède'],
        ['COLD', 'Froid'],
      ]),
    },
    {
      code: 'nextStep',
      label: 'Prochaine étape',
      type: 'select',
      required: true,
      section: 'Qualification',
      options: opts([
        ['CALLBACK', 'Rappeler'],
        ['NEW_VISIT', 'Nouvelle visite'],
        ['BRANCH_APPOINTMENT', 'Rendez-vous en agence'],
        ['NONE', 'Aucune'],
      ]),
    },
  ],
};

export const FORM_CREDIT_FIELD_V1: FormDefinition = {
  code: 'FORM_CREDIT_FIELD',
  version: 1,
  name: 'Enquête crédit terrain',
  domain: 'CREDIT',
  fields: [
    ...COMMON_VISIT_FIELDS,
    {
      code: 'activityVerified',
      label: 'Activité vérifiée sur place',
      type: 'select',
      required: true,
      section: 'Activité',
      options: YES_NO_UNKNOWN,
    },
    {
      code: 'premisesStatus',
      label: 'Local d’activité',
      type: 'select',
      required: true,
      section: 'Activité',
      options: opts([
        ['OWNER', 'Propriétaire'],
        ['TENANT', 'Locataire'],
        ['FAMILY', 'Mis à disposition (famille)'],
        ['NONE', 'Sans local fixe'],
      ]),
    },
    {
      code: 'apparentStock',
      label: 'Stock apparent (FCFA, estimation)',
      type: 'decimal',
      required: false,
      section: 'Activité',
    },
    {
      code: 'declaredMonthlyIncome',
      label: 'Revenus mensuels déclarés (FCFA)',
      type: 'decimal',
      required: true,
      section: 'Capacité',
    },
    {
      code: 'declaredMonthlyCharges',
      label: 'Charges mensuelles déclarées (FCFA)',
      type: 'decimal',
      required: true,
      section: 'Capacité',
    },
    {
      code: 'consistentWithRequest',
      label: 'Cohérence avec la demande',
      type: 'select',
      required: true,
      section: 'Avis',
      options: YES_NO_UNKNOWN,
    },
    {
      code: 'agentOpinion',
      label: 'Avis de l’agent',
      type: 'select',
      required: true,
      section: 'Avis',
      options: opts([
        ['FAVOURABLE', 'Favorable'],
        ['RESERVED', 'Favorable avec réserves'],
        ['UNFAVOURABLE', 'Défavorable'],
      ]),
    },
  ],
};

export const FORM_POST_DISBURSEMENT_V1: FormDefinition = {
  code: 'FORM_POST_DISBURSEMENT',
  version: 1,
  name: 'Visite après décaissement',
  domain: 'CREDIT',
  fields: [
    ...COMMON_VISIT_FIELDS,
    {
      code: 'fundsUsedAsPlanned',
      label: 'Utilisation des fonds conforme',
      type: 'select',
      required: true,
      section: 'Utilisation',
      options: YES_NO_UNKNOWN,
    },
    {
      code: 'investmentObserved',
      label: 'Investissement constaté',
      type: 'textarea',
      required: false,
      section: 'Utilisation',
    },
    {
      code: 'activityRunning',
      label: 'Activité en fonctionnement',
      type: 'boolean',
      required: true,
      section: 'Activité',
    },
    {
      code: 'difficultiesReported',
      label: 'Difficultés signalées',
      type: 'textarea',
      required: false,
      section: 'Activité',
    },
  ],
};

export const FORM_RECOVERY_VISIT_V1: FormDefinition = {
  code: 'FORM_RECOVERY_VISIT',
  version: 1,
  name: 'Visite de recouvrement',
  domain: 'RECOVERY',
  fields: [
    ...COMMON_VISIT_FIELDS,
    // Tentative (population A) ≠ contact effectif (population C) — §4.22, F-018.
    {
      code: 'contactAttempted',
      label: 'Tentative de contact effectuée',
      type: 'boolean',
      required: true,
      section: 'Contact',
    },
    {
      code: 'contactEffective',
      label: 'Contact effectif avec le débiteur',
      type: 'boolean',
      required: true,
      section: 'Contact',
    },
    {
      code: 'arrearsReason',
      label: 'Motif de l’impayé avancé',
      type: 'select',
      required: false,
      section: 'Situation',
      showIf: { field: 'contactEffective', equals: true },
      options: opts([
        ['ACTIVITY_DOWN', 'Baisse d’activité'],
        ['ILLNESS', 'Maladie / événement familial'],
        ['DIVERSION', 'Détournement de l’objet du crédit'],
        ['BAD_FAITH', 'Refus de payer'],
        ['OTHER', 'Autre'],
      ]),
    },
    // Une promesse n'est JAMAIS un paiement (règle 7, D-002) : aucun champ d'encaissement.
    {
      code: 'promiseMade',
      label: 'Promesse de paiement recueillie',
      type: 'boolean',
      required: false,
      section: 'Engagement',
      showIf: { field: 'contactEffective', equals: true },
    },
    {
      code: 'promiseAmount',
      label: 'Montant promis (FCFA)',
      type: 'decimal',
      required: true,
      section: 'Engagement',
      showIf: { field: 'promiseMade', equals: true },
    },
    {
      code: 'promiseDate',
      label: 'Date promise',
      type: 'date',
      required: true,
      section: 'Engagement',
      showIf: { field: 'promiseMade', equals: true },
    },
    {
      code: 'nextRecoveryAction',
      label: 'Prochaine action de recouvrement',
      type: 'select',
      required: true,
      section: 'Suite à donner',
      options: opts([
        ['REVISIT', 'Nouvelle visite'],
        ['CALL', 'Relance téléphonique'],
        ['GUARANTOR', 'Contact de la caution'],
        ['ESCALATE', 'Transmission au chef d’agence'],
        ['NONE', 'Aucune'],
      ]),
    },
  ],
  rules: [
    {
      path: 'contactEffective',
      message: 'Un contact effectif suppose une tentative de contact.',
      test: (p) => !(p.contactEffective === true && p.contactAttempted !== true),
    },
  ],
};

export const FORM_GUARANTEE_LOCATION_V1: FormDefinition = {
  code: 'FORM_GUARANTEE_LOCATION',
  version: 1,
  name: 'Localisation de garantie',
  domain: 'GUARANTEE',
  fields: [
    ...COMMON_VISIT_FIELDS,
    { code: 'assetFound', label: 'Bien trouvé', type: 'boolean', required: true, section: 'Bien' },
    {
      code: 'matchesDescription',
      label: 'Conforme à la description',
      type: 'select',
      required: true,
      section: 'Bien',
      options: YES_NO_UNKNOWN,
    },
    {
      code: 'assetCondition',
      label: 'État du bien',
      type: 'select',
      required: false,
      section: 'Bien',
      showIf: { field: 'assetFound', equals: true },
      options: opts([
        ['GOOD', 'Bon'],
        ['FAIR', 'Moyen'],
        ['POOR', 'Dégradé'],
      ]),
    },
    {
      code: 'occupant',
      label: 'Occupant / détenteur',
      type: 'text',
      required: false,
      section: 'Bien',
    },
    {
      code: 'accessNotes',
      label: 'Conditions d’accès',
      type: 'textarea',
      required: false,
      section: 'Bien',
    },
  ],
};

export const FORM_MOBILE_SAVINGS_CONTROL_V1: FormDefinition = {
  code: 'FORM_MOBILE_SAVINGS_CONTROL',
  version: 1,
  name: 'Supervision Épargne mobile',
  domain: 'MOBILE_SAVINGS',
  fields: [
    ...COMMON_VISIT_FIELDS,
    {
      code: 'collectorMet',
      label: 'Collecteur rencontré',
      type: 'boolean',
      required: true,
      section: 'Collecte',
    },
    {
      code: 'booksChecked',
      label: 'Carnets de collecte vérifiés',
      type: 'number',
      required: true,
      section: 'Collecte',
      min: 0,
      max: 500,
    },
    {
      code: 'discrepanciesFound',
      label: 'Écarts constatés',
      type: 'boolean',
      required: true,
      section: 'Contrôle',
    },
    {
      code: 'discrepancyDetails',
      label: 'Détail des écarts',
      type: 'textarea',
      required: true,
      section: 'Contrôle',
      showIf: { field: 'discrepanciesFound', equals: true },
    },
    {
      code: 'clientSatisfaction',
      label: 'Satisfaction du client',
      type: 'select',
      required: false,
      section: 'Contrôle',
      options: opts([
        ['SATISFIED', 'Satisfait'],
        ['NEUTRAL', 'Neutre'],
        ['UNSATISFIED', 'Insatisfait'],
      ]),
    },
    {
      code: 'anomalies',
      label: 'Anomalies à signaler',
      type: 'textarea',
      required: false,
      section: 'Contrôle',
    },
  ],
};

/**
 * Contre-vérification (§4.19, D-022, D-024). Champs propres au contrôleur ; les champs comparables
 * du formulaire contrôlé y sont ajoutés à l'exécution par `counterVerificationForm()` avec leurs
 * codes d'origine, pour aligner CONSTAT INITIAL | CONSTAT SUPERVISEUR | ÉCART.
 */
export const FORM_COUNTER_VERIFICATION_V1: FormDefinition = {
  code: 'FORM_COUNTER_VERIFICATION',
  version: 1,
  name: 'Contre-vérification',
  domain: 'CONTROL',
  fields: [
    ...COMMON_VISIT_FIELDS,
    {
      code: 'placeMatches',
      label: 'Le lieu visité correspond au lieu déclaré dans le rapport initial',
      type: 'select',
      required: true,
      section: 'Contrôle du lieu',
      options: YES_NO_UNKNOWN,
    },
    {
      code: 'supportingDocuments',
      label: 'Justificatifs consultés',
      type: 'textarea',
      required: false,
      section: 'Conclusion',
    },
    {
      code: 'conclusion',
      label: 'Conclusion du contrôleur',
      type: 'select',
      required: true,
      section: 'Conclusion',
      options: opts([
        ['CONFIRMED', 'Constat initial confirmé'],
        ['PARTIALLY_CONFIRMED', 'Constat initial partiellement confirmé'],
        ['NOT_CONFIRMED', 'Constat initial non confirmé'],
        ['NOT_VERIFIABLE', 'Vérification impossible'],
      ]),
      help: 'Appréciation des faits constatés, sans qualification des personnes.',
    },
  ],
};

export const FORM_MOBILE_SAVINGS_CONTROL_V2: FormDefinition = {
  ...FORM_MOBILE_SAVINGS_CONTROL_V1,
  version: 2,
  fields: [
    ...FORM_MOBILE_SAVINGS_CONTROL_V1.fields.filter((field) => field.code !== 'anomalies'),
    {
      code: 'commercialName',
      label: 'Commerciale contrôlée',
      type: 'text',
      required: true,
      section: 'Contrôle',
    },
    {
      code: 'activityZone',
      label: 'Zone d’activité',
      type: 'text',
      required: true,
      section: 'Contrôle',
    },
    {
      code: 'controlType',
      label: 'Type de contrôle',
      type: 'text',
      required: true,
      section: 'Contrôle',
    },
    {
      code: 'documentsUsed',
      label: 'Documents utilisés',
      type: 'text',
      required: true,
      section: 'Contrôle',
    },
    {
      code: 'portfolioTotal',
      label: 'Clients du portefeuille',
      type: 'number',
      required: true,
      section: 'Couverture',
      min: 0,
    },
    {
      code: 'clientsTargeted',
      label: 'Clients ciblés',
      type: 'number',
      required: true,
      section: 'Couverture',
      min: 0,
    },
    {
      code: 'clientsChecked',
      label: 'Clients contrôlés',
      type: 'number',
      required: true,
      section: 'Couverture',
      min: 0,
    },
    {
      code: 'clientsAbsent',
      label: 'Clients non contrôlés ou absents',
      type: 'number',
      required: true,
      section: 'Couverture',
      min: 0,
    },
    {
      code: 'absenceReasons',
      label: 'Motifs des absences ou des contrôles non réalisés',
      type: 'textarea',
      required: false,
      section: 'Bilan',
    },
    {
      code: 'majorFindings',
      label: 'Anomalies majeures constatées',
      type: 'textarea',
      required: true,
      section: 'Bilan',
    },
    {
      code: 'minorFindings',
      label: 'Anomalies mineures constatées',
      type: 'textarea',
      required: true,
      section: 'Bilan',
    },
    {
      code: 'commercialRecommendations',
      label: 'Recommandations pour la commerciale',
      type: 'textarea',
      required: true,
      section: 'Bilan',
    },
    {
      code: 'agencyRecommendations',
      label: 'Recommandations pour l’agence',
      type: 'textarea',
      required: true,
      section: 'Bilan',
    },
  ],
  rules: [
    {
      path: 'clientsTargeted',
      message:
        'Les effectifs doivent être des entiers et les clients ciblés doivent appartenir au portefeuille.',
      test: (p) =>
        ['portfolioTotal', 'clientsTargeted', 'clientsChecked', 'clientsAbsent'].every((k) =>
          Number.isInteger(p[k]),
        ) && Number(p.clientsTargeted) <= Number(p.portfolioTotal),
    },
    {
      path: 'clientsChecked',
      message:
        'La somme des clients contrôlés et non contrôlés doit correspondre aux clients ciblés.',
      test: (p) => Number(p.clientsChecked) + Number(p.clientsAbsent) === Number(p.clientsTargeted),
    },
    {
      path: 'absenceReasons',
      message: 'Précisez les motifs pour les clients non contrôlés.',
      test: (p) => !Number(p.clientsAbsent) || Boolean(String(p.absenceReasons ?? '').trim()),
    },
  ],
};

export const FORM_MOBILE_SAVINGS_CONTROL_V3: FormDefinition = {
  ...FORM_MOBILE_SAVINGS_CONTROL_V2,
  version: 3,
  fields: FORM_MOBILE_SAVINGS_CONTROL_V2.fields.flatMap((field) => {
    if (field.code === 'clientsAbsent') {
      return [
        {
          ...field,
          label: 'Clients absents',
          readOnly: true,
          help: 'Calculé depuis la grille des passages.',
        },
        {
          code: 'clientsNotVisited',
          label: 'Clients ciblés non visités',
          type: 'number',
          required: true,
          section: 'Couverture',
          min: 0,
          readOnly: true,
          help: 'Calculé depuis les clients ciblés sans résultat de passage.',
        },
      ];
    }
    if (['clientsTargeted', 'clientsChecked'].includes(field.code)) {
      return [
        {
          ...field,
          readOnly: true,
          help:
            field.code === 'clientsTargeted'
              ? 'Calculé depuis les clients inclus dans la mission.'
              : 'Calculé depuis les passages marqués « Client contrôlé ».',
        },
      ];
    }
    if (field.code === 'portfolioTotal') {
      return [
        {
          ...field,
          help: 'Effectif total du portefeuille du collecteur à la date de la sortie.',
        },
      ];
    }
    if (field.code === 'absenceReasons') {
      return [{ ...field, label: 'Motifs des absences constatées' }];
    }
    return [field];
  }),
  rules: [
    {
      path: 'clientsTargeted',
      message: 'Les effectifs doivent être des entiers et les clients ciblés appartenir au portefeuille.',
      test: (p) =>
        ['portfolioTotal', 'clientsTargeted', 'clientsChecked', 'clientsAbsent', 'clientsNotVisited']
          .every((k) => Number.isInteger(p[k])) &&
        Number(p.clientsTargeted) <= Number(p.portfolioTotal),
    },
    {
      path: 'clientsChecked',
      message:
        'Les clients contrôlés, absents et non visités doivent couvrir exactement les clients ciblés.',
      test: (p) =>
        Number(p.clientsChecked) + Number(p.clientsAbsent) + Number(p.clientsNotVisited) ===
        Number(p.clientsTargeted),
    },
    {
      path: 'absenceReasons',
      message: 'Précisez les motifs des absences constatées.',
      test: (p) => !Number(p.clientsAbsent) || Boolean(String(p.absenceReasons ?? '').trim()),
    },
  ],
};
