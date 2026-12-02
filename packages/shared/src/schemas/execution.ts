// Schémas d'exécution terrain (§4.7–4.14, §8) : visites, rapports, preuves, prospects, lieux.
// Les horodatages *AtDevice sont fournis par le terminal au moment de l'action (jamais à l'envoi) ;
// les horodatages serveur sont posés par l'API (règle 5).
import { z } from 'zod';
import {
  GPS_COHERENCE_STATUSES,
  LOCATION_TYPES,
  PROSPECT_STATUSES,
  REPORT_REVIEW_STATUSES,
  REPORT_STATUSES,
} from '../enums/index';

const deviceTime = z.iso.datetime({ offset: true, error: 'Horodatage du terminal invalide.' });

export const GPS_UNAVAILABLE_REASONS = [
  'PERMISSION_DENIED',
  'POSITION_UNAVAILABLE',
  'TIMEOUT',
  'NOT_SUPPORTED',
] as const;
export type GpsUnavailableReason = (typeof GPS_UNAVAILABLE_REASONS)[number];
export const GPS_UNAVAILABLE_LABELS: Record<GpsUnavailableReason, string> = {
  PERMISSION_DENIED: 'Autorisation de localisation refusée',
  POSITION_UNAVAILABLE: 'Position indisponible',
  TIMEOUT: 'Délai de localisation dépassé',
  NOT_SUPPORTED: 'Localisation non prise en charge par le terminal',
};

/** Capture GPS PONCTUELLE (jamais de suivi continu). */
export const gpsCaptureSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100_000),
  capturedAtDevice: deviceTime,
});
export type GpsCaptureInput = z.infer<typeof gpsCaptureSchema>;

const positionOrReason = {
  gps: gpsCaptureSchema.optional(),
  gpsUnavailableReason: z.enum(GPS_UNAVAILABLE_REASONS).optional(),
};
const requirePositionOrReason = (v: { gps?: unknown; gpsUnavailableReason?: unknown }) =>
  !!v.gps !== !!v.gpsUnavailableReason;
const POSITION_OR_REASON = {
  message: 'Fournir soit une position GPS, soit le motif de son absence.',
  path: ['gps'],
};

export const missionStartSchema = z
  .object({
    startedAtDevice: deviceTime,
    deviceId: z.string().max(120).optional(),
    offline: z.boolean().default(false),
    ...positionOrReason,
  })
  .refine(requirePositionOrReason, POSITION_OR_REASON);
export type MissionStartInput = z.infer<typeof missionStartSchema>;

export const visitCheckOutSchema = z
  .object({ endedAtDevice: deviceTime, offline: z.boolean().default(false), ...positionOrReason })
  .refine(requirePositionOrReason, POSITION_OR_REASON);
export type VisitCheckOutInput = z.infer<typeof visitCheckOutSchema>;

const payload = z.record(z.string(), z.unknown());

export const reportCreateSchema = z.object({
  missionId: z.uuid(),
  startedAtDevice: deviceTime,
  payload: payload.default({}),
  offline: z.boolean().default(false),
});

export const reportSaveSchema = z.object({ payload, recordedAtDevice: deviceTime.optional() });

/** Soumission : contenu final + heure de saisie sur le terminal. Le serveur fige et calcule. */
export const reportSubmitSchema = z.object({
  payload,
  recordedAtDevice: deviceTime,
  offline: z.boolean().default(false),
});
export type ReportSubmitInput = z.infer<typeof reportSubmitSchema>;

export const addendumSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, 'Motif de la correction requis (10 caractères minimum).')
    .max(1000),
  changes: payload.refine((c) => Object.keys(c).length > 0, {
    message: 'Aucune correction fournie.',
  }),
});

export const reportReviewSchema = z.object({
  outcome: z.enum(['REVIEWED', 'REQUIRES_REVIEW']),
  comment: z.string().trim().max(1000).optional(),
});

export const reportDetailSchema = z.object({
  id: z.uuid(),
  visitId: z.uuid().nullable(),
  mission: z.object({
    id: z.uuid(),
    reference: z.string(),
    title: z.string(),
    status: z.string(),
    agency: z.object({ id: z.uuid(), code: z.string(), name: z.string() }),
    targetLabel: z.string(),
  }),
  author: z.object({ id: z.uuid(), name: z.string(), employeeCode: z.string() }),
  form: z.object({
    code: z.string(),
    version: z.number(),
    name: z.string(),
    definition: z.unknown(),
  }),
  status: z.enum(REPORT_STATUSES),
  payload: z.record(z.string(), z.unknown()),
  timestamps: z.object({
    visitStartedAtDevice: z.string().nullable(),
    visitEndedAtDevice: z.string().nullable(),
    startedAtDevice: z.string().nullable(),
    recordedAtDevice: z.string().nullable(),
    receivedAtServer: z.string().nullable(),
    syncedAtServer: z.string().nullable(),
  }),
  offline: z.boolean(),
  coherence: z
    .object({
      status: z.enum(GPS_COHERENCE_STATUSES),
      explanation: z.string().nullable(),
      distanceMeters: z.number().nullable(),
    })
    .nullable(),
  visit: z
    .object({
      checkIn: z
        .object({ latitude: z.number(), longitude: z.number(), accuracyMeters: z.number() })
        .nullable(),
      checkOut: z
        .object({ latitude: z.number(), longitude: z.number(), accuracyMeters: z.number() })
        .nullable(),
      checkInGpsUnavailableReason: z.string().nullable(),
      checkOutGpsUnavailableReason: z.string().nullable(),
    })
    .nullable(),
  review: z.object({ status: z.enum(REPORT_REVIEW_STATUSES), reason: z.string().nullable() }),
  immutableHash: z.string().nullable(),
  hashVerified: z.boolean().nullable(),
  versions: z.array(
    z.object({
      versionNumber: z.number(),
      kind: z.string(),
      hash: z.string(),
      createdAt: z.string(),
      createdBy: z.string(),
    }),
  ),
  addenda: z.array(
    z.object({
      id: z.uuid(),
      reason: z.string(),
      changes: z.record(z.string(), z.unknown()),
      createdAt: z.string(),
      author: z.string(),
    }),
  ),
  evidence: z.array(
    z.object({
      id: z.uuid(),
      mimeType: z.string(),
      sizeBytes: z.number(),
      sha256: z.string(),
      originalFileName: z.string(),
      capturedAtDevice: z.string().nullable(),
      uploadedAtServer: z.string(),
    }),
  ),
  /** Contre-vérifications liées (rapport contrôlé) ou propre contre-vérification (rapport de contrôle). */
  counterVerifications: z.array(
    z.object({
      id: z.uuid(),
      status: z.enum(['DRAFT', 'SUBMITTED']),
      overall: z.enum(['CONCORDANT', 'DIVERGENT', 'NON_VERIFIABLE']).nullable(),
      createdAt: z.string(),
    }),
  ),
  isCounterVerification: z.boolean(),
  allowedActions: z.array(z.string()),
});
export type ReportDetail = z.infer<typeof reportDetailSchema>;

// --- Preuves (D-009) ---------------------------------------------------------------------
export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;
export const EVIDENCE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

// --- Prospects et lieux (scénario 1, F-013) ----------------------------------------------
const locationFields = {
  locationType: z.enum(LOCATION_TYPES),
  description: z.string().trim().max(300).optional(),
  addressText: z.string().trim().min(3, 'Adresse ou repère requis.').max(300),
  neighborhood: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  gps: gpsCaptureSchema.optional(),
};

export const prospectLocationSchema = z.object({
  ...locationFields,
  locationType: z.enum(['BUSINESS', 'HOME']),
});
export type ProspectLocationInput = z.infer<typeof prospectLocationSchema>;

export const prospectCreateSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Prénom requis.').max(80),
    lastName: z.string().trim().min(1, 'Nom requis.').max(80),
    businessName: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    activity: z.string().trim().max(120).optional(),
    interest: z.string().trim().max(120).optional(),
    agencyId: z.uuid(),
    recordedAtDevice: deviceTime,
    location: z.object(locationFields).optional(), // compatibilité avec les opérations déjà en file
    locations: z.array(prospectLocationSchema).min(1).max(2).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.location && v.locations)
      ctx.addIssue({
        code: 'custom',
        path: ['locations'],
        message: 'Utilisez locations ou location, pas les deux.',
      });
    if (v.locations && new Set(v.locations.map((l) => l.locationType)).size !== v.locations.length)
      ctx.addIssue({
        code: 'custom',
        path: ['locations'],
        message: 'Un seul domicile et un seul lieu d’activité sont autorisés.',
      });
  });
export type ProspectCreateInput = z.infer<typeof prospectCreateSchema>;

export const prospectUpdateSchema = z
  .object({
    phone: z.string().trim().max(30).nullable(),
    activity: z.string().trim().max(120).nullable(),
    interest: z.string().trim().max(120).nullable(),
    qualification: z.string().trim().max(300).nullable(),
    status: z.enum(PROSPECT_STATUSES),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });

export const locationCreateSchema = z.object({
  ownerType: z.enum(['CLIENT', 'PROSPECT', 'GUARANTEE', 'GUARANTOR']),
  ownerId: z.uuid(),
  ...locationFields,
});

/** Mise à jour d'un lieu : toujours motivée et historisée (LocationHistory). */
export const locationUpdateSchema = z
  .object({
    gps: gpsCaptureSchema.optional(),
    verificationStatus: z.enum(['VISITED', 'VERIFIED', 'DISPUTED', 'OBSOLETE']).optional(),
    reason: z.string().trim().min(5, 'Motif de la modification requis.').max(500),
  })
  .refine((v) => v.gps || v.verificationStatus, { message: 'Aucune modification fournie.' });
