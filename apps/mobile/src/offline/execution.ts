import {
  clientPlacesCreateSchema,
  guaranteeCreateSchema,
  guarantorCreateSchema,
  type ClientPlaceInput,
  type GuaranteeCreate,
  type GuarantorCreate,
} from '@cecaw/shared';
import { prospectCreateSchema, type ProspectCreateInput } from '@cecaw/shared';
// Actions terrain de l'agent. Chacune est d'abord ENREGISTRÉE LOCALEMENT (file chiffrée) avec
// l'heure du terminal capturée à l'action, puis synchronisée : rien n'est « envoyé » avant la
// confirmation du serveur.
import {
  type FormPayload,
  type FormRef,
  MISSION_TYPES,
  counterVerificationForm,
  getForm,
  latestForm,
} from '@cecaw/shared';
import { type CaptureResult, deviceId } from '@/services/device';
import { open, seal } from './crypto';
import { type LocalVisit, type OutboxOperation, db, keyProvider } from './db';
import { enqueue, enqueueDraftSave } from './outbox';
import { requestSync } from './runtime';

const nowIso = () => new Date().toISOString();
const offline = () => typeof navigator !== 'undefined' && !navigator.onLine;

/**
 * Formulaire de la mission. Pour une contre-vérification, il est composé avec la version figée
 * du formulaire contrôlé (mêmes codes de champs, D-024) ; sans elle, aucun formulaire.
 */
export function formFor(missionTypeCode: string, controlled?: FormRef | null, version?: number) {
  const code = MISSION_TYPES.find((t) => t.code === missionTypeCode)?.formCode;
  const def = code
    ? version === undefined
      ? latestForm(code)
      : getForm(code, version)
    : undefined;
  if (!def || def.domain !== 'CONTROL') return def;
  const target = controlled ? getForm(controlled.code, controlled.version) : undefined;
  return target ? counterVerificationForm(def, target) : undefined;
}

export interface MissionRef {
  id: string;
  reference: string;
  missionTypeCode: string;
  formVersion?: number;
  /** Formulaire du rapport contrôlé (missions de contre-vérification uniquement). */
  controlledForm?: FormRef | null;
}

export async function startVisit(mission: MissionRef, capture: CaptureResult) {
  const form = formFor(mission.missionTypeCode, mission.controlledForm, mission.formVersion);
  if (!form) throw new Error('Aucun formulaire pour ce type de mission.');
  const startedAtDevice = nowIso();
  const start = await enqueue(db, keyProvider, {
    type: 'MISSION_START',
    entityLocalId: mission.id,
    label: mission.reference,
    method: 'POST',
    path: `/missions/${mission.id}/start`,
    payload: { startedAtDevice, deviceId: deviceId(), offline: offline(), ...capture },
    recordedAtDevice: startedAtDevice,
  });
  const report = await enqueue(db, keyProvider, {
    type: 'REPORT_CREATE',
    entityLocalId: mission.id,
    label: mission.reference,
    method: 'POST',
    path: '/reports',
    payload: { missionId: mission.id, startedAtDevice, payload: {}, offline: offline() },
    dependsOn: [start.opId],
    recordedAtDevice: startedAtDevice,
  });
  await db.visits.put({
    missionId: mission.id,
    missionReference: mission.reference,
    formCode: form.code,
    formVersion: form.version,
    payload: await seal(keyProvider, {}),
    startedAtDevice,
    startOpId: start.opId,
    reportOpId: report.opId,
    photoOpIds: [],
    updatedAt: Date.now(),
  });
  requestSync(true);
}

export async function readDraft(visit: LocalVisit): Promise<FormPayload> {
  return open<FormPayload>(keyProvider, visit.payload);
}

/** Sauvegarde locale chiffrée du brouillon (immédiate, sans réseau). */
export async function saveDraftLocally(missionId: string, payload: FormPayload) {
  await db.visits.update(missionId, {
    payload: await seal(keyProvider, payload),
    updatedAt: Date.now(),
  });
}

/** Envoi du brouillon au serveur (une seule sauvegarde en attente par rapport). */
export async function queueDraftSave(visit: LocalVisit, payload: FormPayload) {
  await saveDraftLocally(visit.missionId, payload);
  await enqueueDraftSave(db, keyProvider, {
    type: 'REPORT_SAVE',
    entityLocalId: visit.missionId,
    label: visit.missionReference,
    method: 'PATCH',
    path: `/reports/{op:${visit.reportOpId}}`,
    payload: { payload, recordedAtDevice: nowIso() },
    dependsOn: [visit.reportOpId],
    recordedAtDevice: nowIso(),
  });
  requestSync(true);
}

export async function addPhoto(
  visit: LocalVisit,
  photo: { data: ArrayBuffer; mimeType: string },
  capture: CaptureResult | null,
) {
  const capturedAtDevice = nowIso();
  const gps = capture && 'gps' in capture ? capture.gps : null;
  const op = await enqueue(db, keyProvider, {
    type: 'EVIDENCE_UPLOAD',
    entityLocalId: visit.missionId,
    label: visit.missionReference,
    method: 'POST',
    path: '/evidence',
    payload: {
      reportId: `{op:${visit.reportOpId}}`,
      capturedAtDevice,
      ...(gps
        ? { latitude: gps.latitude, longitude: gps.longitude, accuracyMeters: gps.accuracyMeters }
        : {}),
    },
    blob: { ...photo, fileName: `photo-${capturedAtDevice.replaceAll(':', '-')}.jpg` },
    dependsOn: [visit.reportOpId],
    recordedAtDevice: capturedAtDevice,
  });
  await db.visits.update(visit.missionId, {
    photoOpIds: [...visit.photoOpIds, op.opId],
    updatedAt: Date.now(),
  });
  requestSync(true);
}

export async function recordSupervisionStop(
  visit: LocalVisit,
  clientId: string,
  outcome: 'CHECKED' | 'ABSENT',
) {
  const recordedAtDevice = nowIso();
  await enqueue(db, keyProvider, {
    type: 'SUPERVISION_STOP',
    entityLocalId: visit.missionId,
    label: visit.missionReference,
    method: 'POST',
    path: `/missions/${visit.missionId}/supervision-stops/${clientId}`,
    payload: { outcome, recordedAtDevice, offline: offline() },
    dependsOn: [visit.startOpId],
    recordedAtDevice,
  });
  requestSync(true);
}

export async function readSupervisionOutcomes(operations: OutboxOperation[]) {
  const outcomes: Record<string, 'CHECKED' | 'ABSENT'> = {};
  for (const operation of operations) {
    if (operation.type !== 'SUPERVISION_STOP') continue;
    const clientId = operation.path.split('/').at(-1);
    if (!clientId) continue;
    const payload = await open<{ outcome?: unknown }>(keyProvider, operation.payload);
    if (payload.outcome === 'CHECKED' || payload.outcome === 'ABSENT') {
      outcomes[clientId] = payload.outcome;
    }
  }
  return outcomes;
}

export async function endVisit(visit: LocalVisit, capture: CaptureResult) {
  const endedAtDevice = nowIso();
  const op = await enqueue(db, keyProvider, {
    type: 'VISIT_CHECK_OUT',
    entityLocalId: visit.missionId,
    label: visit.missionReference,
    method: 'POST',
    path: `/visits/{op:${visit.startOpId}}/check-out`,
    payload: { endedAtDevice, offline: offline(), ...capture },
    dependsOn: [
      visit.startOpId,
      ...(await db.outbox
        .where('entityLocalId')
        .equals(visit.missionId)
        .filter((op) => op.type === 'SUPERVISION_STOP')
        .primaryKeys()),
    ],
    recordedAtDevice: endedAtDevice,
  });
  await db.visits.update(visit.missionId, {
    endedAtDevice,
    checkOutOpId: op.opId,
    updatedAt: Date.now(),
  });
  requestSync(true);
}

/** Soumission : l'heure de saisie est celle de l'action ; le rapport n'est figé qu'à la confirmation. */
export async function submitReport(visit: LocalVisit, payload: FormPayload) {
  if (!visit.checkOutOpId) throw new Error('Terminez la visite avant de soumettre le rapport.');
  const recordedAtDevice = nowIso();
  await saveDraftLocally(visit.missionId, payload);
  const op = await enqueue(db, keyProvider, {
    type: 'REPORT_SUBMIT',
    entityLocalId: visit.missionId,
    label: visit.missionReference,
    method: 'POST',
    path: `/reports/{op:${visit.reportOpId}}/submit`,
    payload: { payload, recordedAtDevice, offline: offline() },
    // Les photos et la fin de visite doivent être confirmées avant la soumission (rapport figé ensuite).
    dependsOn: [visit.reportOpId, visit.checkOutOpId, ...visit.photoOpIds],
    recordedAtDevice,
  });
  await db.visits.update(visit.missionId, {
    submittedAtDevice: recordedAtDevice,
    submitOpId: op.opId,
    updatedAt: Date.now(),
  });
  requestSync(true);
}

export async function createProspectOffline(input: Omit<ProspectCreateInput, 'recordedAtDevice'>) {
  const recordedAtDevice = nowIso();
  const payload = prospectCreateSchema.parse({ ...input, recordedAtDevice });
  const localId = crypto.randomUUID();
  await enqueue(db, keyProvider, {
    type: 'PROSPECT_CREATE',
    entityLocalId: localId,
    label: input.businessName || `${input.lastName} ${input.firstName}`,
    method: 'POST',
    path: '/prospects',
    payload,
    recordedAtDevice,
  });
  requestSync(true);
  return localId;
}

/**
 * Reprise d'une visite démarrée ailleurs (autre terminal, données de démonstration) : on
 * récupère le brouillon et la visite du serveur, et on les inscrit comme déjà synchronisés.
 */
export async function resumeVisit(
  mission: MissionRef,
  fetchReport: () => Promise<{
    id: string;
    visitId: string | null;
    payload: Record<string, unknown>;
    status: string;
    form: FormRef;
    timestamps: { visitStartedAtDevice: string | null; visitEndedAtDevice: string | null };
  } | null>,
) {
  const report = await fetchReport();
  if (!report || !report.visitId || report.status !== 'DRAFT') {
    throw new Error('Aucun brouillon à reprendre pour cette mission.');
  }
  const form = formFor(mission.missionTypeCode, mission.controlledForm, report.form.version);
  if (!form) throw new Error('Aucun formulaire pour ce type de mission.');
  const at = report.timestamps.visitStartedAtDevice ?? nowIso();
  const synthetic = (
    type: 'MISSION_START' | 'REPORT_CREATE' | 'VISIT_CHECK_OUT',
    serverId: string,
  ) =>
    enqueue(db, keyProvider, {
      type,
      entityLocalId: mission.id,
      label: mission.reference,
      method: 'POST',
      path: 'reprise',
      payload: {},
      recordedAtDevice: at,
    }).then(async (op) => {
      await db.outbox.update(op.opId, { status: 'SYNCED', serverId, syncedAt: nowIso() });
      return op;
    });
  const start = await synthetic('MISSION_START', report.visitId);
  const created = await synthetic('REPORT_CREATE', report.id);
  const checkOut = report.timestamps.visitEndedAtDevice
    ? await synthetic('VISIT_CHECK_OUT', report.visitId)
    : null;
  await db.visits.put({
    missionId: mission.id,
    missionReference: mission.reference,
    formCode: form.code,
    formVersion: form.version,
    payload: await seal(keyProvider, report.payload),
    startedAtDevice: at,
    ...(report.timestamps.visitEndedAtDevice && checkOut
      ? { endedAtDevice: report.timestamps.visitEndedAtDevice, checkOutOpId: checkOut.opId }
      : {}),
    startOpId: start.opId,
    reportOpId: created.opId,
    photoOpIds: [],
    updatedAt: Date.now(),
  });
}

export async function createClientLocationsOffline(
  clientId: string,
  locations: ClientPlaceInput[],
) {
  const recordedAtDevice = nowIso();
  const payload = clientPlacesCreateSchema.parse({ recordedAtDevice, locations });
  await enqueue(db, keyProvider, {
    type: 'CLIENT_LOCATIONS_CREATE',
    entityLocalId: clientId,
    label: 'Localisations client',
    method: 'POST',
    path: `/clients/${clientId}/locations`,
    payload,
    recordedAtDevice,
  });
  requestSync(true);
}

/**
 * D-041 : déclaration d'une garantie ou d'une caution, mise en file chiffrée. L'horodatage du
 * terminal est celui de la saisie ; le serveur ajoute réception et synchronisation. L'écran ne
 * montre « enregistrée » qu'après confirmation du serveur (écran Synchro, règle 9).
 */
export async function declareGuaranteeOffline(
  loanId: string,
  loanLabel: string,
  input:
    { kind: 'GUARANTEE'; body: GuaranteeCreate } | { kind: 'GUARANTOR'; body: GuarantorCreate },
) {
  const recordedAtDevice = input.body.recordedAtDevice || nowIso();
  const guarantee = input.kind === 'GUARANTEE';
  const payload = guarantee
    ? guaranteeCreateSchema.parse({ ...input.body, recordedAtDevice, offlineQueued: true })
    : guarantorCreateSchema.parse({ ...input.body, recordedAtDevice, offlineQueued: true });
  await enqueue(db, keyProvider, {
    type: guarantee ? 'GUARANTEE_CREATE' : 'GUARANTOR_CREATE',
    entityLocalId: loanId,
    label: `${guarantee ? 'Garantie' : 'Caution'} · ${loanLabel}`,
    method: 'POST',
    path: `/loans/${loanId}/${guarantee ? 'guarantees' : 'guarantors'}`,
    payload,
    recordedAtDevice,
  });
  requestSync(true);
}
