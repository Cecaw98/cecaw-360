// Catalogue des types de mission (§1.4, §4.9, D-013, D-014). Un seul moteur de missions :
// les domaines ne diffèrent que par ces paramètres et par leur formulaire versionné.
import type { MissionDomain, MissionTargetType } from '../enums/index';

export interface MissionTypeDefinition {
  code: string;
  name: string;
  domain: MissionDomain;
  requiresGps: boolean;
  requiresPhoto: boolean;
  /** D-014 : true => clôture seulement après relecture hiérarchique. */
  requiresSupervisorReview: boolean;
  /** D-013 : true => une sortie spontanée peut être démarrée sans validation. */
  spontaneousAllowed: boolean;
  /** D-013 : false => le type ne peut jamais être déclaré spontanément. */
  declarable: boolean;
  /** Formulaire métier associé (§4.9), livré à l'étape 3. */
  formCode: string;
  targetTypes: readonly MissionTargetType[];
}

export const MISSION_TYPES: readonly MissionTypeDefinition[] = Object.freeze([
  {
    code: 'PROSPECTION_VISIT',
    name: 'Visite de prospection',
    domain: 'PROSPECTION',
    requiresGps: true,
    requiresPhoto: false,
    requiresSupervisorReview: false,
    spontaneousAllowed: true,
    declarable: true,
    formCode: 'FORM_PROSPECTION',
    targetTypes: ['PROSPECT'],
  },
  {
    code: 'CREDIT_FIELD_SURVEY',
    name: 'Enquête crédit terrain',
    domain: 'CREDIT',
    requiresGps: true,
    requiresPhoto: true,
    requiresSupervisorReview: true,
    spontaneousAllowed: false,
    declarable: true,
    formCode: 'FORM_CREDIT_FIELD',
    targetTypes: ['CLIENT', 'PROSPECT'],
  },
  {
    code: 'CREDIT_POST_DISBURSEMENT',
    name: 'Visite après décaissement',
    domain: 'CREDIT',
    requiresGps: true,
    requiresPhoto: true,
    requiresSupervisorReview: true,
    spontaneousAllowed: false,
    declarable: true,
    formCode: 'FORM_POST_DISBURSEMENT',
    targetTypes: ['CLIENT'],
  },
  {
    code: 'RECOVERY_VISIT',
    name: 'Visite de recouvrement',
    domain: 'RECOVERY',
    requiresGps: true,
    requiresPhoto: false,
    requiresSupervisorReview: false,
    spontaneousAllowed: true,
    declarable: true,
    formCode: 'FORM_RECOVERY_VISIT',
    targetTypes: ['CLIENT'],
  },
  {
    code: 'GUARANTEE_LOCATION',
    name: 'Localisation de garantie',
    domain: 'GUARANTEE',
    requiresGps: true,
    requiresPhoto: true,
    requiresSupervisorReview: false,
    spontaneousAllowed: true,
    declarable: true,
    formCode: 'FORM_GUARANTEE_LOCATION',
    targetTypes: ['CLIENT'],
  },
  {
    code: 'MOBILE_SAVINGS_SUPERVISION',
    name: 'Supervision Épargne mobile',
    domain: 'MOBILE_SAVINGS',
    requiresGps: true,
    requiresPhoto: false,
    requiresSupervisorReview: false,
    spontaneousAllowed: false,
    declarable: true,
    formCode: 'FORM_MOBILE_SAVINGS_CONTROL',
    targetTypes: ['CLIENT'],
  },
  {
    code: 'COUNTER_VERIFICATION',
    name: 'Contre-vérification',
    domain: 'CONTROL',
    requiresGps: true,
    requiresPhoto: false,
    requiresSupervisorReview: true,
    spontaneousAllowed: false,
    declarable: false,
    formCode: 'FORM_COUNTER_VERIFICATION',
    targetTypes: ['MISSION'],
  },
]);

export const DOMAIN_LABELS: Record<MissionDomain, string> = {
  PROSPECTION: 'Prospection',
  CREDIT: 'Crédit',
  RECOVERY: 'Recouvrement',
  GUARANTEE: 'Garanties',
  MOBILE_SAVINGS: 'Épargne mobile',
  CONTROL: 'Contrôle',
};
