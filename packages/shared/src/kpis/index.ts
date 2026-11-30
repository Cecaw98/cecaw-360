// Indicateurs K01 à K10 (§4.27–4.28, D-002, D-005, D-019, D-020). Définitions uniques : affichées
// par le web, synchronisées dans KpiDefinition par le seed, calculées par l'API depuis la base.
// Règle 8 : source absente => DONNÉES NON DISPONIBLES ; dénominateur nul => NON CALCULABLE ;
// jamais de 0 de remplacement, jamais de valeur codée en dur.
import { z } from 'zod';
import type { ThresholdCode } from '../constants/index';
import { MISSION_DOMAINS } from '../enums/index';
import { type KpiState, rate } from '../workflows/recovery';

export const KPI_CODES = [
  'K01',
  'K02',
  'K03',
  'K04',
  'K05',
  'K06',
  'K07',
  'K08',
  'K09',
  'K10',
] as const;
export type KpiCode = (typeof KPI_CODES)[number];

export interface KpiDefinitionShared {
  code: KpiCode;
  name: string;
  formula: string;
  numeratorDefinition: string;
  denominatorDefinition: string;
  sourceDescription: string;
  refreshFrequency: string;
  /** Pourcentage, ou nombre (K08). */
  unit: 'PERCENT' | 'COUNT';
  /** Plus haut = mieux (true), plus bas = mieux (false). */
  higherIsBetter: boolean;
  parameters: readonly ThresholdCode[];
  decision: string;
  /** Liste détaillée correspondante (même périmètre). */
  detailPath: string;
}

const AT_READ = 'Calculé à la lecture, à chaque consultation';

export const KPI_DEFINITIONS: Readonly<Record<KpiCode, KpiDefinitionShared>> = Object.freeze({
  K01: {
    code: 'K01',
    name: 'Taux de réalisation des missions',
    formula: 'Missions clôturées éligibles / Missions planifiées éligibles × 100',
    numeratorDefinition: 'Missions du dénominateur au statut « clôturée ».',
    denominatorDefinition:
      'Missions dont la date prévue tombe dans la période, hors brouillons et missions annulées ; une mission reportée compte à sa nouvelle date.',
    sourceDescription: 'Missions et historique de statuts (CECAW 360)',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: [],
    decision: 'D-005',
    detailPath: '/missions',
  },
  K02: {
    code: 'K02',
    name: 'Rapports transmis dans les délais',
    formula: 'Rapports reçus dans le délai défini / Rapports attendus × 100',
    numeratorDefinition:
      'Rapports reçus par le serveur au plus tard REPORT_SUBMISSION_DEADLINE_MINUTES après la fin de visite (à défaut, la fin prévue).',
    denominatorDefinition:
      'Missions non annulées dont la fin de visite, ou à défaut la fin prévue, tombe dans la période et dont le délai est écoulé ; un rapport attendu jamais reçu compte hors délai.',
    sourceDescription: 'Missions, visites et rapports (horodatage de réception serveur)',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: ['REPORT_SUBMISSION_DEADLINE_MINUTES'],
    decision: 'D-005',
    detailPath: '/reports',
  },
  K03: {
    code: 'K03',
    name: 'Rapports saisis sur place',
    formula:
      'Rapports avec cohérence GPS et temporelle suffisante / Rapports éligibles avec lieu de référence vérifié × 100',
    numeratorDefinition: 'Rapports du dénominateur au statut « Sur place, cohérent ».',
    denominatorDefinition:
      'Rapports soumis dans la période dont le lieu de référence de la mission est vérifié.',
    sourceDescription: 'Rapports figés, visites (GPS ponctuel) et lieux de référence',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: ['MAX_GPS_DISTANCE_METERS', 'MAX_GPS_ACCURACY_METERS', 'MAX_REPORT_DELAY_MINUTES'],
    decision: 'D-020',
    detailPath: '/reports?coherence=ON_SITE_COHERENT',
  },
  K04: {
    code: 'K04',
    name: 'Taux de contre-vérification',
    formula: 'Missions avec contre-visite / Missions éligibles à contrôle × 100',
    numeratorDefinition: 'Missions du dénominateur ayant une contre-vérification soumise.',
    denominatorDefinition:
      'Missions réalisées (rapport soumis ou clôturées) dont la fin de visite tombe dans la période, hors missions de contre-vérification.',
    sourceDescription: 'Missions et contre-vérifications',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: [],
    decision: 'D-020',
    detailPath: '/verifications',
  },
  K05: {
    code: 'K05',
    name: 'Actions clôturées dans les délais',
    formula: 'Actions clôturées dans les délais / Actions échues éligibles × 100',
    numeratorDefinition:
      'Actions du dénominateur terminées (heure de réalisation retenue) au plus tard à l’échéance.',
    denominatorDefinition: 'Actions dont l’échéance, passée, tombe dans la période.',
    sourceDescription: 'Actions de suivi et leur historique',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: [],
    decision: 'D-020, D-025',
    detailPath: '/actions',
  },
  K06: {
    code: 'K06',
    name: 'Débiteurs avec action',
    formula: 'Débiteurs distincts ayant reçu une action / Débiteurs distincts en impayé × 100',
    numeratorDefinition:
      'Débiteurs du snapshot ayant au moins un rapport de recouvrement soumis dans la période (tentative comprise).',
    denominatorDefinition: 'Débiteurs distincts en impayé du snapshot retenu.',
    sourceDescription: 'Snapshot d’impayés importé (lecture seule) et rapports de recouvrement',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: [],
    decision: 'D-006, D-019',
    detailPath: '/recovery',
  },
  K07: {
    code: 'K07',
    name: 'Débiteurs contactés',
    formula: 'Débiteurs distincts avec contact effectif / Débiteurs distincts en impayé × 100',
    numeratorDefinition:
      'Débiteurs du snapshot dont au moins un rapport de la période indique un contact effectif.',
    denominatorDefinition: 'Débiteurs distincts en impayé du snapshot retenu.',
    sourceDescription: 'Snapshot d’impayés importé (lecture seule) et rapports de recouvrement',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: true,
    parameters: [],
    decision: 'D-006, D-019',
    detailPath: '/recovery',
  },
  K08: {
    code: 'K08',
    name: 'Débiteurs sans action',
    formula:
      'Nombre de débiteurs distincts du snapshot n’ayant reçu aucune action pendant la période',
    numeratorDefinition: 'Débiteurs du snapshot sans rapport de recouvrement dans la période.',
    denominatorDefinition: 'Sans objet (nombre).',
    sourceDescription: 'Snapshot d’impayés importé (lecture seule) et rapports de recouvrement',
    refreshFrequency: AT_READ,
    unit: 'COUNT',
    higherIsBetter: false,
    parameters: [],
    decision: 'D-006, D-019',
    detailPath: '/recovery',
  },
  K09: {
    code: 'K09',
    name: 'Promesses échues non honorées',
    formula:
      'Promesses échues vérifiées non honorées / Promesses échues dont le statut financier est vérifiable × 100',
    numeratorDefinition: 'Promesses du dénominateur vérifiées « non honorées ».',
    denominatorDefinition:
      'Promesses échues dans la période ayant un résultat de vérification honorée, partielle ou non honorée ; les promesses « À VÉRIFIER » et contestées en sont exclues.',
    sourceDescription:
      'Promesses de paiement et vérifications manuelles par un tiers (aucun rapprochement automatique)',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: false,
    parameters: [],
    decision: 'D-002',
    detailPath: '/recovery?tab=promises',
  },
  K10: {
    code: 'K10',
    name: 'Rapports rédigés tardivement',
    formula:
      'Rapports dont le délai fin de visite → saisie dépasse le seuil / Rapports éligibles × 100',
    numeratorDefinition:
      'Rapports du dénominateur saisis plus de MAX_REPORT_DELAY_MINUTES après la fin de visite (heure du terminal).',
    denominatorDefinition: 'Rapports soumis dans la période dont la fin de visite est connue.',
    sourceDescription: 'Rapports et visites (horodatages du terminal)',
    refreshFrequency: AT_READ,
    unit: 'PERCENT',
    higherIsBetter: false,
    parameters: ['MAX_REPORT_DELAY_MINUTES'],
    decision: 'D-005',
    detailPath: '/reports?coherence=LATE_REPORT',
  },
});

export const kpiQuerySchema = z.object({
  codes: z
    .union([z.enum(KPI_CODES), z.array(z.enum(KPI_CODES))])
    .optional()
    .transform((v) => (v === undefined ? [...KPI_CODES] : Array.isArray(v) ? v : [v])),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  /** Jour de référence (défaut : aujourd'hui à Douala) si from/to absents : 30 jours. */
  referenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  regionId: z.uuid().optional(),
  agencyId: z.uuid().optional(),
  agentId: z.uuid().optional(),
  missionTypeId: z.uuid().optional(),
  domain: z.enum(MISSION_DOMAINS).optional(),
  snapshotDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type KpiQuery = z.infer<typeof kpiQuerySchema>;

export const kpiResultSchema = z.object({
  code: z.enum(KPI_CODES),
  name: z.string(),
  formula: z.string(),
  unit: z.enum(['PERCENT', 'COUNT']),
  higherIsBetter: z.boolean(),
  period: z.object({ from: z.string(), to: z.string() }),
  snapshotDate: z.string().nullable(),
  scope: z.object({
    agencyIds: z.array(z.uuid()),
    regionId: z.uuid().nullable(),
    agentId: z.uuid().nullable(),
    missionTypeId: z.uuid().nullable(),
    domain: z.string().nullable(),
  }),
  numerator: z.number().nullable(),
  denominator: z.number().nullable(),
  value: z.number().nullable(),
  status: z.enum(['OK', 'NON_CALCULABLE', 'DONNEES_NON_DISPONIBLES']),
  explanation: z.string().nullable(),
  parameters: z.array(z.object({ code: z.string(), value: z.number(), provisional: z.boolean() })),
  detailPath: z.string(),
  refreshedAt: z.string(),
  source: z.string(),
});
export type KpiResult = z.infer<typeof kpiResultSchema>;

/** Valeur d'un ratio selon la règle 8 (pourcentage arrondi au dixième). */
export function kpiRatio(numerator: number | null, denominator: number | null) {
  const r = rate(numerator, denominator);
  return { status: r.state as KpiState, value: r.value, numerator, denominator };
}

/** Indicateur en nombre (K08) : nul seulement si la source existe ; sinon non disponible. */
export function kpiCount(count: number | null, sourceAvailable: boolean) {
  if (!sourceAvailable || count === null)
    return {
      status: 'DONNEES_NON_DISPONIBLES' as KpiState,
      value: null,
      numerator: null,
      denominator: null,
    };
  return { status: 'OK' as KpiState, value: count, numerator: count, denominator: null };
}
