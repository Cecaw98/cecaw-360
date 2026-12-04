// Rapports de visite (§4.8–4.12, §4.18, D-004, D-014).
// - Brouillon modifiable par son auteur ; soumission = rapport FIGÉ (trigger en base) ;
// - version initiale hachée SHA-256 ; corrections uniquement par addenda chaînés ;
// - le payload est validé contre la version du formulaire ATTACHÉE au rapport ;
// - cohérence GPS et temporelle calculée par la règle partagée, jamais de qualification de fraude.
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  type FormDefinition,
  type FormPayload,
  MISSION_TYPES,
  buildReportSnapshot,
  type ReportDetail,
  type ReportSubmitInput,
  isSupervisionStopOutcome,
  summarizeSupervisionCoverage,
  supervisionFormVersionForTargetCount,
  evaluateCoherence,
  grantedScope,
  payloadSchema,
  resolveReportForm,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { canonicalJson, sha256 } from '../../lib/hash.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import { canExecuteMission, canOnMission } from '../missions/missions.policy.js';
import type { ActionsService } from '../actions/actions.service.js';
import type { RecoveryService } from '../recovery/recovery.service.js';
import type { VerificationsService } from '../verifications/verifications.service.js';
import type { Meta } from './visits.service.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

const reportInclude = {
  mission: {
    include: { agency: { select: { id: true, code: true, name: true } }, missionType: true },
  },
  visit: true,
  formTemplate: true,
  versions: { orderBy: { versionNumber: 'asc' } },
  addenda: { orderBy: { createdAt: 'asc' } },
  evidence: { orderBy: { uploadedAtServer: 'asc' } },
} as const;
type ReportRow = Prisma.ReportGetPayload<{ include: typeof reportInclude }>;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function validationError(
  def: FormDefinition,
  error: { issues: { path: PropertyKey[]; message: string }[] },
) {
  return new AppError(
    'VALIDATION_ERROR',
    `Le formulaire « ${def.name} » contient des erreurs.`,
    error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message })),
  );
}

export class ReportsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly verifications?: Pick<VerificationsService, 'recordFindings'>,
    private readonly actions?: Pick<ActionsService, 'createFromReport'>,
    private readonly recovery?: Pick<RecoveryService, 'createFromReport'>,
  ) {}

  // ----------------------------------------------------------------- contrôle d'accès

  /** Lecture : OWN = auteur ; AGENCY = agence de la mission dans le périmètre. Sinon 404. */
  private assertRead(
    user: AuthUser,
    report: { authorId: string; mission: { agencyId: string } } | null,
  ) {
    const scope = grantedScope(user.permissions, 'report', 'read');
    const ok =
      !!report &&
      !!scope &&
      accessibleAgencyIds(user, scope).includes(report.mission.agencyId) &&
      (scope === 'AGENCY' || report.authorId === user.id);
    if (!ok) throw notFound('Rapport introuvable ou hors de votre périmètre.');
  }

  /**
   * Définition effective d'un rapport : sa version figée, composée avec la version du formulaire
   * contrôlé pour une contre-vérification (D-024).
   */
  private async formOf(
    db: Db,
    report: { missionId: string; formCode: string; formVersion: number },
  ): Promise<FormDefinition> {
    const cv = await db.counterVerification.findUnique({
      where: { verificationMissionId: report.missionId },
      select: { originalReport: { select: { formVersion: true, formTemplate: true } } },
    });
    const controlled = cv
      ? { code: cv.originalReport.formTemplate.code, version: cv.originalReport.formVersion }
      : null;
    const def = resolveReportForm(
      { code: report.formCode, version: report.formVersion },
      controlled,
    );
    if (!def)
      throw new AppError(
        'INTERNAL_ERROR',
        `Formulaire ${report.formCode} v${report.formVersion} absent du registre.`,
      );
    return def;
  }

  /** Droit d'écriture : mission ordinaire (report:*) ou contre-vérification (D-022). */
  private canWrite(
    user: AuthUser,
    action: 'create' | 'submit',
    mission: { missionType: { domain: string } },
  ) {
    return mission.missionType.domain === 'CONTROL'
      ? !!grantedScope(user.permissions, 'verification', 'execute')
      : !!grantedScope(user.permissions, 'report', action);
  }

  // ----------------------------------------------------------------- brouillon

  async create(
    tx: Tx,
    user: AuthUser,
    input: {
      missionId: string;
      startedAtDevice: string;
      payload: Record<string, unknown>;
      offline: boolean;
    },
    meta: Meta,
  ) {
    const mission = await tx.mission.findUnique({
      where: { id: input.missionId },
      include: { missionType: true },
    });
    if (!mission || !canOnMission(user, 'read', mission) || mission.assignedToId !== user.id) {
      throw notFound('Mission introuvable ou hors de votre périmètre.');
    }
    if (!this.canWrite(user, 'create', mission) || !canExecuteMission(user, mission))
      throw forbidden();
    if (mission.status !== 'IN_PROGRESS') {
      throw new AppError(
        'BUSINESS_RULE',
        'Le rapport ne peut être commencé qu’une fois la mission démarrée.',
      );
    }
    const existing = await tx.report.findUnique({
      where: { missionId_authorId: { missionId: mission.id, authorId: user.id } },
    });
    if (existing) {
      throw new AppError('CONFLICT', 'Un rapport existe déjà pour cette mission.', {
        reportId: existing.id,
      });
    }
    const formCode = MISSION_TYPES.find((t) => t.code === mission.missionType.code)?.formCode;
    let template = mission.missionType.formTemplateId
      ? await tx.formTemplate.findUnique({ where: { id: mission.missionType.formTemplateId } })
      : await tx.formTemplate.findFirst({
          where: { code: formCode, active: true },
          orderBy: { version: 'desc' },
        });
    if (mission.missionType.code === 'MOBILE_SAVINGS_SUPERVISION') {
      const targetCount = await tx.supervisionStop.count({ where: { missionId: mission.id } });
      template = await tx.formTemplate.findUnique({
        where: {
          code_version: {
            code: 'FORM_MOBILE_SAVINGS_CONTROL',
            version: supervisionFormVersionForTargetCount(targetCount),
          },
        },
      });
    }
    if (!template)
      throw new AppError('BUSINESS_RULE', 'Aucune version de formulaire disponible pour ce type de mission.');
    const def = await this.formOf(tx, {
      missionId: mission.id,
      formCode: template.code,
      formVersion: template.version,
    });
    const parsed = payloadSchema(def, 'draft').safeParse(input.payload);
    if (!parsed.success) throw validationError(def, parsed.error);

    const visit = await tx.visit.findUnique({ where: { missionId: mission.id } });
    const report = await tx.report.create({
      data: {
        missionId: mission.id,
        visitId: visit?.id ?? null,
        authorId: user.id,
        formTemplateId: template.id,
        formVersion: template.version,
        status: 'DRAFT',
        payloadJson: parsed.data as Prisma.InputJsonValue,
        startedAtDevice: new Date(input.startedAtDevice),
        offlineFlag: input.offline,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'REPORT_DRAFT_CREATED',
      entityType: 'Report',
      entityId: report.id,
      agencyId: mission.agencyId,
      after: { missionId: mission.id, form: `${template.code} v${template.version}` },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return this.detail(user, report.id, tx);
  }

  async saveDraft(
    user: AuthUser,
    id: string,
    input: { payload: Record<string, unknown>; recordedAtDevice?: string },
  ) {
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: { mission: true, formTemplate: true },
    });
    this.assertRead(user, report);
    if (report!.authorId !== user.id) throw forbidden('Seul l’auteur peut modifier son brouillon.');
    if (report!.status !== 'DRAFT') {
      throw new AppError(
        'CONFLICT',
        'Ce rapport est déjà soumis : il est figé. Utilisez un addendum pour le corriger.',
      );
    }
    const def = await this.formOf(this.prisma, {
      missionId: report!.missionId,
      formCode: report!.formTemplate.code,
      formVersion: report!.formVersion,
    });
    const parsed = payloadSchema(def, 'draft').safeParse(input.payload);
    if (!parsed.success) throw validationError(def, parsed.error);
    await this.prisma.report.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        payloadJson: parsed.data as Prisma.InputJsonValue,
        ...(input.recordedAtDevice ? { recordedAtDevice: new Date(input.recordedAtDevice) } : {}),
      },
    });
    return this.detail(user, id);
  }

  // ----------------------------------------------------------------- soumission

  async submit(
    tx: Tx,
    user: AuthUser,
    id: string,
    input: ReportSubmitInput,
    meta: Meta & { receivedAt: Date },
  ) {
    const report = await tx.report.findUnique({
      where: { id },
      include: { mission: { include: { missionType: true } }, formTemplate: true, visit: true },
    });
    this.assertRead(user, report);
    const r = report!;
    if (r.authorId !== user.id || !this.canWrite(user, 'submit', r.mission)) {
      throw forbidden('Seul l’auteur peut soumettre ce rapport.');
    }
    if (r.status !== 'DRAFT') {
      throw new AppError(
        'CONFLICT',
        'Ce rapport est déjà soumis : il est figé. Utilisez un addendum pour le corriger.',
      );
    }
    if (!r.visit || !r.visit.checkOutAtDevice) {
      throw new AppError(
        'BUSINESS_RULE',
        'Terminez la visite (départ du lieu) avant de soumettre le rapport.',
      );
    }
    if (r.mission.status !== 'IN_PROGRESS') {
      throw new AppError(
        'CONFLICT',
        'La mission n’est plus en cours : le rapport ne peut pas être soumis.',
      );
    }

    // Validation contre la version du formulaire attachée au rapport (jamais la version active).
    const def = await this.formOf(tx, {
      missionId: r.missionId,
      formCode: r.formTemplate.code,
      formVersion: r.formVersion,
    });
    const parsed = payloadSchema(def, 'submit').safeParse(input.payload);
    if (!parsed.success) throw validationError(def, parsed.error);
    const payload = parsed.data as FormPayload;
    if (
      r.mission.missionType.code === 'MOBILE_SAVINGS_SUPERVISION' &&
      r.formTemplate.code === 'FORM_MOBILE_SAVINGS_CONTROL' &&
      r.formVersion >= 3
    ) {
      const stops = await tx.supervisionStop.findMany({
        where: { missionId: r.missionId },
        select: { outcome: true },
      });
      const outcomes = stops.map((stop) => {
        if (!isSupervisionStopOutcome(stop.outcome))
          throw new AppError('INTERNAL_ERROR', 'Résultat de passage Épargne mobile invalide en base.');
        return stop.outcome;
      });
      const counts = summarizeSupervisionCoverage(outcomes);
      if (Object.entries(counts).some(([field, count]) => payload[field] !== count)) {
        throw new AppError(
          'BUSINESS_RULE',
          'Les effectifs du rapport ne correspondent pas aux résultats de la grille des passages.',
        );
      }
    }

    const recordedAtDevice = new Date(input.recordedAtDevice);
    const coherence = evaluateCoherence({
      reference: await this.referenceLocation(tx, r.mission),
      captures: [
        r.visit.checkInLatitude !== null && r.visit.checkInLongitude !== null
          ? {
              latitude: r.visit.checkInLatitude,
              longitude: r.visit.checkInLongitude,
              accuracyMeters: r.visit.checkInAccuracyMeters ?? Infinity,
            }
          : null,
        r.visit.checkOutLatitude !== null && r.visit.checkOutLongitude !== null
          ? {
              latitude: r.visit.checkOutLatitude,
              longitude: r.visit.checkOutLongitude,
              accuracyMeters: r.visit.checkOutAccuracyMeters ?? Infinity,
            }
          : null,
      ].filter((c): c is NonNullable<typeof c> => c !== null),
      visitStartedAtDevice: r.visit.checkInAtDevice,
      visitEndedAtDevice: r.visit.checkOutAtDevice,
      recordedAtDevice,
      receivedAtServer: meta.receivedAt,
      thresholds: {
        maxDistanceMeters: await thresholdValue(this.prisma, 'MAX_GPS_DISTANCE_METERS'),
        maxAccuracyMeters: await thresholdValue(this.prisma, 'MAX_GPS_ACCURACY_METERS'),
        maxReportDelayMinutes: await thresholdValue(this.prisma, 'MAX_REPORT_DELAY_MINUTES'),
      },
    });

    // Instantané figé et haché (§4.18). Toute vérification ultérieure recalcule cette empreinte.
    const snapshot = buildReportSnapshot({
      reportId: r.id,
      missionId: r.missionId,
      missionReference: r.mission.reference,
      authorId: r.authorId,
      formCode: r.formTemplate.code,
      formVersion: r.formVersion,
      payload,
      visitStartedAtDevice: r.visit.checkInAtDevice,
      visitEndedAtDevice: r.visit.checkOutAtDevice,
      startedAtDevice: r.startedAtDevice,
      recordedAtDevice,
      receivedAtServer: meta.receivedAt,
      checkIn:
        r.visit.checkInLatitude !== null && r.visit.checkInLongitude !== null
          ? [r.visit.checkInLatitude, r.visit.checkInLongitude, r.visit.checkInAccuracyMeters]
          : null,
      checkOut:
        r.visit.checkOutLatitude !== null && r.visit.checkOutLongitude !== null
          ? [r.visit.checkOutLatitude, r.visit.checkOutLongitude, r.visit.checkOutAccuracyMeters]
          : null,
      coherence: { status: coherence.status, distanceMeters: coherence.distanceMeters },
    });
    const hash = sha256(canonicalJson(snapshot));
    const syncedAt = new Date();

    const frozen = await tx.report.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        status: 'SUBMITTED',
        payloadJson: payload as Prisma.InputJsonValue,
        recordedAtDevice,
        submittedAtServer: meta.receivedAt,
        syncedAtServer: syncedAt,
        offlineFlag: r.offlineFlag || input.offline,
        gpsCoherenceStatus: coherence.status,
        gpsCoherenceExplanation: coherence.explanations.join(' '),
        distanceMeters: coherence.distanceMeters,
        immutableHash: hash,
      },
    });
    if (frozen.count === 0)
      throw new AppError('CONFLICT', 'Ce rapport vient d’être soumis par ailleurs.');
    await tx.reportVersion.create({
      data: {
        reportId: id,
        versionNumber: 1,
        payloadJson: snapshot as Prisma.InputJsonValue,
        hash,
        kind: 'INITIAL',
        createdById: user.id,
      },
    });

    // Contact (F-018) : tentative et contact effectif portés par la visite (populations A et C).
    // Une contre-visite n'est pas une intervention de recouvrement : elle ne compte jamais dans
    // les populations A et C (D-019) ; son constat de contact reste dans le rapport et la comparaison.
    const counts = r.mission.missionType.domain !== 'CONTROL';
    await tx.visit.update({
      where: { id: r.visit.id },
      data: {
        visitOutcome: typeof payload.visitOutcome === 'string' ? payload.visitOutcome : null,
        contactAttempted:
          counts && (payload.contactAttempted === true || payload.contactEffective === true),
        contactEffective: counts && payload.contactEffective === true,
      },
    });

    // Mission : rapport soumis, puis clôture automatique si aucune relecture n'est exigée (D-014).
    await tx.mission.update({
      where: { id: r.missionId },
      data: {
        status: r.mission.missionType.requiresSupervisorReview ? 'REPORT_SUBMITTED' : 'CLOSED',
        completedAt: r.visit.checkOutAtDevice,
        ...(r.mission.missionType.requiresSupervisorReview ? {} : { closedAt: syncedAt }),
      },
    });
    await tx.missionStatusHistory.create({
      data: {
        missionId: r.missionId,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'REPORT_SUBMITTED',
        action: 'submit_report',
        changedById: user.id,
        changedAt: meta.receivedAt,
      },
    });
    if (!r.mission.missionType.requiresSupervisorReview) {
      await tx.missionStatusHistory.create({
        data: {
          missionId: r.missionId,
          fromStatus: 'REPORT_SUBMITTED',
          toStatus: 'CLOSED',
          action: 'close',
          reason: 'Clôture automatique à la soumission (D-014)',
          changedById: user.id,
          changedAt: syncedAt,
        },
      });
    }
    // Promesse recueillie (recouvrement) -> PaymentPromise, jamais un paiement (D-002, F-019).
    if (this.recovery) {
      await this.recovery.createFromReport(tx, {
        authorId: user.id,
        mission: r.mission,
        domain: r.mission.missionType.domain,
        payload,
        meta,
      });
    }
    // Actions à poursuivre du rapport -> action de suivi (D-025), dans la même transaction.
    // Une contre-visite n'en crée pas : les actions correctives se décident sur ses écarts.
    if (r.mission.missionType.domain !== 'CONTROL' && this.actions) {
      await this.actions.createFromReport(tx, {
        reportId: r.id,
        authorId: user.id,
        mission: r.mission,
        payload,
        recordedAt: recordedAtDevice,
        meta,
      });
    }
    // Contre-vérification : comparaison calculée et enregistrée dans la même transaction.
    if (r.mission.missionType.domain === 'CONTROL') {
      if (!this.verifications)
        throw new AppError('INTERNAL_ERROR', 'Module des contre-vérifications indisponible.');
      await this.verifications.recordFindings(tx, {
        missionId: r.missionId,
        authorId: user.id,
        payload,
        distanceMeters: coherence.distanceMeters,
        performedAt: r.visit.checkInAtDevice ?? recordedAtDevice,
        submittedAt: meta.receivedAt,
        meta,
      });
    }
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'REPORT_SUBMITTED',
      entityType: 'Report',
      entityId: id,
      agencyId: r.mission.agencyId,
      after: { hash, coherence: coherence.status, offline: r.offlineFlag || input.offline },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return this.detail(user, id, tx);
  }

  /** Lieu de référence : celui de la mission, sinon le premier lieu actif de la cible. */
  private async referenceLocation(
    db: Db,
    mission: { locationId: string | null; targetId: string; agencyId: string },
  ) {
    const loc = mission.locationId
      ? await db.location.findUnique({ where: { id: mission.locationId } })
      : await db.location.findFirst({
          where: {
            ownerId: mission.targetId,
            agencyId: mission.agencyId,
            active: true,
            latitude: { not: null },
          },
          orderBy: [{ verificationStatus: 'desc' }, { createdAt: 'asc' }],
        });
    if (!loc || loc.latitude === null || loc.longitude === null) return null;
    return {
      latitude: loc.latitude,
      longitude: loc.longitude,
      verified: loc.verificationStatus === 'VERIFIED',
    };
  }

  // ----------------------------------------------------------------- après soumission

  async addendum(
    tx: Tx,
    user: AuthUser,
    id: string,
    input: { reason: string; changes: Record<string, unknown> },
    meta: Meta,
  ) {
    const report = await tx.report.findUnique({
      where: { id },
      include: {
        mission: true,
        formTemplate: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });
    this.assertRead(user, report);
    const r = report!;
    if (r.authorId !== user.id || !grantedScope(user.permissions, 'report', 'addendum')) {
      throw forbidden('Seul l’auteur du rapport peut y ajouter un addendum.');
    }
    if (r.status !== 'SUBMITTED')
      throw new AppError('BUSINESS_RULE', 'Un addendum ne concerne qu’un rapport soumis.');
    const def = await this.formOf(tx, {
      missionId: r.missionId,
      formCode: r.formTemplate.code,
      formVersion: r.formVersion,
    });
    const parsed = payloadSchema(def, 'draft').safeParse(input.changes);
    if (!parsed.success) throw validationError(def, parsed.error);

    const previous = r.versions[0]!;
    const addendum = await tx.reportAddendum.create({
      data: {
        reportId: id,
        authorId: user.id,
        reason: input.reason,
        changesJson: parsed.data as Prisma.InputJsonValue,
      },
    });
    // Version chaînée : l'empreinte inclut celle de la version précédente.
    const versionPayload = {
      addendumId: addendum.id,
      reason: input.reason,
      changes: parsed.data,
      previousHash: previous.hash,
    };
    await tx.reportVersion.create({
      data: {
        reportId: id,
        versionNumber: previous.versionNumber + 1,
        payloadJson: versionPayload as Prisma.InputJsonValue,
        hash: sha256(canonicalJson(versionPayload)),
        kind: 'ADDENDUM',
        createdById: user.id,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'REPORT_ADDENDUM_ADDED',
      entityType: 'Report',
      entityId: id,
      agencyId: r.mission.agencyId,
      after: { fields: Object.keys(parsed.data) },
      reason: input.reason,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return this.detail(user, id, tx);
  }

  async review(
    user: AuthUser,
    id: string,
    input: { outcome: 'REVIEWED' | 'REQUIRES_REVIEW'; comment?: string },
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const report = await tx.report.findUnique({
        where: { id },
        include: { mission: { include: { missionType: true } } },
      });
      this.assertRead(user, report);
      const r = report!;
      const scope = grantedScope(user.permissions, 'report', 'review');
      if (!scope || !accessibleAgencyIds(user, scope).includes(r.mission.agencyId))
        throw forbidden();
      // Séparation des tâches : on ne relit pas son propre rapport.
      if (r.authorId === user.id)
        throw forbidden('Vous ne pouvez pas relire votre propre rapport.');
      if (r.status !== 'SUBMITTED')
        throw new AppError('BUSINESS_RULE', 'Seul un rapport soumis peut être relu.');
      await tx.report.update({
        where: { id },
        data: { verificationStatus: input.outcome, verificationReason: input.comment ?? null },
      });
      const now = new Date();
      if (
        input.outcome === 'REVIEWED' &&
        r.mission.status === 'REPORT_SUBMITTED' &&
        r.mission.missionType.requiresSupervisorReview
      ) {
        await tx.mission.update({
          where: { id: r.missionId },
          data: { status: 'CLOSED', closedAt: now },
        });
        await tx.missionStatusHistory.create({
          data: {
            missionId: r.missionId,
            fromStatus: 'REPORT_SUBMITTED',
            toStatus: 'CLOSED',
            action: 'close',
            reason: 'Rapport relu par l’encadrement (D-014)',
            changedById: user.id,
            changedAt: now,
          },
        });
      }
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'REPORT_REVIEWED',
        entityType: 'Report',
        entityId: id,
        agencyId: r.mission.agencyId,
        after: { outcome: input.outcome },
        reason: input.comment ?? null,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.detail(user, id, tx);
    });
  }

  // ----------------------------------------------------------------- lecture

  async list(
    user: AuthUser,
    q: {
      page: number;
      pageSize: number;
      missionId?: string;
      status?: string;
      coherence?: string;
      review?: string;
    },
  ) {
    const scope = grantedScope(user.permissions, 'report', 'read');
    if (!scope) throw forbidden();
    const where: Prisma.ReportWhereInput = {
      mission: { agencyId: { in: accessibleAgencyIds(user, scope) } },
      ...(scope === 'OWN' ? { authorId: user.id } : {}),
      ...(q.missionId ? { missionId: q.missionId } : {}),
      ...(q.status ? { status: q.status as Prisma.EnumReportStatusFilter['equals'] } : {}),
      ...(q.coherence
        ? {
            gpsCoherenceStatus:
              q.coherence as Prisma.EnumGpsCoherenceStatusNullableFilter['equals'],
          }
        : {}),
      ...(q.review
        ? { verificationStatus: q.review as Prisma.EnumReportReviewStatusFilter['equals'] }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.report.findMany({
        where,
        include: {
          mission: {
            select: { id: true, reference: true, title: true, agency: { select: { name: true } } },
          },
        },
        orderBy: [{ submittedAtServer: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.report.count({ where }),
    ]);
    const authors = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: rows.map((r) => r.authorId) } },
          select: { id: true, firstName: true, lastName: true },
        })
      ).map((u) => [u.id, `${u.firstName} ${u.lastName}`]),
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: r.status,
        mission: {
          id: r.mission.id,
          reference: r.mission.reference,
          title: r.mission.title,
          agency: r.mission.agency.name,
        },
        author: authors.get(r.authorId) ?? '—',
        coherence: r.gpsCoherenceStatus,
        review: r.verificationStatus,
        recordedAtDevice: iso(r.recordedAtDevice),
        submittedAtServer: iso(r.submittedAtServer),
        offline: r.offlineFlag,
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async detail(user: AuthUser, id: string, db: Db = this.prisma): Promise<ReportDetail> {
    const r = await db.report.findUnique({ where: { id }, include: reportInclude });
    this.assertRead(user, r);
    return this.present(user, r!, db);
  }

  /** Données brutes pour le PDF (accès déjà contrôlé par detail()). */
  async row(user: AuthUser, id: string) {
    const r = await this.prisma.report.findUnique({ where: { id }, include: reportInclude });
    this.assertRead(user, r);
    return r!;
  }

  private async present(user: AuthUser, r: ReportRow, db: Db): Promise<ReportDetail> {
    const userIds = [
      r.authorId,
      ...r.versions.map((v) => v.createdById),
      ...r.addenda.map((a) => a.authorId),
    ];
    const users = new Map(
      (
        await db.user.findMany({
          where: { id: { in: [...new Set(userIds)] } },
          select: { id: true, firstName: true, lastName: true, employeeCode: true },
        })
      ).map((u) => [u.id, u]),
    );
    const name = (id: string) => {
      const u = users.get(id);
      return u ? `${u.firstName} ${u.lastName}` : '—';
    };
    const targetLabel =
      r.mission.targetType === 'CLIENT'
        ? ((
            await db.clientReference.findUnique({
              where: { id: r.mission.targetId },
              select: { displayName: true },
            })
          )?.displayName ?? '—')
        : r.mission.targetType === 'PROSPECT'
          ? await db.prospect
              .findUnique({
                where: { id: r.mission.targetId },
                select: { firstName: true, lastName: true, businessName: true },
              })
              .then((p) => (p ? (p.businessName ?? `${p.lastName} ${p.firstName}`) : '—'))
          : '—';
    const def = await this.formOf(db, {
      missionId: r.missionId,
      formCode: r.formTemplate.code,
      formVersion: r.formVersion,
    });
    const initial = r.versions.find((v) => v.kind === 'INITIAL');
    const hashVerified = initial
      ? sha256(canonicalJson(initial.payloadJson)) === initial.hash &&
        initial.hash === r.immutableHash
      : null;
    const v = r.visit;
    const point = (lat: number | null, lng: number | null, acc: number | null) =>
      lat !== null && lng !== null
        ? { latitude: lat, longitude: lng, accuracyMeters: acc ?? 0 }
        : null;

    const actions: string[] = [];
    const reviewScope = grantedScope(user.permissions, 'report', 'review');
    if (r.status === 'DRAFT' && r.authorId === user.id) actions.push('edit', 'submit');
    if (
      r.status === 'SUBMITTED' &&
      r.authorId === user.id &&
      grantedScope(user.permissions, 'report', 'addendum')
    )
      actions.push('addendum');
    if (
      r.status === 'SUBMITTED' &&
      r.authorId !== user.id &&
      reviewScope &&
      accessibleAgencyIds(user, reviewScope).includes(r.mission.agencyId)
    ) {
      actions.push('review');
    }
    if (r.status === 'SUBMITTED') actions.push('pdf');
    const isControl = r.mission.missionType.domain === 'CONTROL';
    const cvRead = grantedScope(user.permissions, 'verification', 'read');
    const counterVerifications =
      cvRead && accessibleAgencyIds(user, cvRead).includes(r.mission.agencyId)
        ? await db.counterVerification.findMany({
            where: isControl ? { verificationMissionId: r.missionId } : { originalReportId: r.id },
            select: { id: true, status: true, findingsJson: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
    const cvCreate = grantedScope(user.permissions, 'verification', 'create');
    if (
      r.status === 'SUBMITTED' &&
      !isControl &&
      r.authorId !== user.id &&
      cvCreate &&
      accessibleAgencyIds(user, cvCreate).includes(r.mission.agencyId)
    )
      actions.push('counter_verify');

    return {
      id: r.id,
      visitId: r.visitId,
      mission: {
        id: r.mission.id,
        reference: r.mission.reference,
        title: r.mission.title,
        status: r.mission.status,
        agency: r.mission.agency,
        targetLabel,
      },
      author: {
        id: r.authorId,
        name: name(r.authorId),
        employeeCode: users.get(r.authorId)?.employeeCode ?? '—',
      },
      form: {
        code: r.formTemplate.code,
        version: r.formVersion,
        name: def.name,
        definition: { fields: def.fields },
      },
      status: r.status,
      payload: (r.payloadJson ?? {}) as Record<string, unknown>,
      timestamps: {
        visitStartedAtDevice: iso(v?.checkInAtDevice),
        visitEndedAtDevice: iso(v?.checkOutAtDevice),
        startedAtDevice: iso(r.startedAtDevice),
        recordedAtDevice: iso(r.recordedAtDevice),
        receivedAtServer: iso(r.submittedAtServer),
        syncedAtServer: iso(r.syncedAtServer),
      },
      offline: r.offlineFlag,
      coherence: r.gpsCoherenceStatus
        ? {
            status: r.gpsCoherenceStatus,
            explanation: r.gpsCoherenceExplanation,
            distanceMeters: r.distanceMeters,
          }
        : null,
      visit: v
        ? {
            checkIn: point(v.checkInLatitude, v.checkInLongitude, v.checkInAccuracyMeters),
            checkOut: point(v.checkOutLatitude, v.checkOutLongitude, v.checkOutAccuracyMeters),
            checkInGpsUnavailableReason: v.checkInGpsUnavailableReason,
            checkOutGpsUnavailableReason: v.checkOutGpsUnavailableReason,
          }
        : null,
      review: { status: r.verificationStatus, reason: r.verificationReason },
      immutableHash: r.immutableHash,
      hashVerified,
      versions: r.versions.map((x) => ({
        versionNumber: x.versionNumber,
        kind: x.kind,
        hash: x.hash,
        createdAt: x.createdAt.toISOString(),
        createdBy: name(x.createdById),
      })),
      addenda: r.addenda.map((a) => ({
        id: a.id,
        reason: a.reason,
        changes: a.changesJson as Record<string, unknown>,
        createdAt: a.createdAt.toISOString(),
        author: name(a.authorId),
      })),
      evidence: r.evidence.map((e) => ({
        id: e.id,
        mimeType: e.mimeType,
        sizeBytes: e.sizeBytes,
        sha256: e.sha256,
        originalFileName: e.originalFileName,
        capturedAtDevice: iso(e.capturedAtDevice),
        uploadedAtServer: e.uploadedAtServer.toISOString(),
      })),
      counterVerifications: counterVerifications.map((c) => ({
        id: c.id,
        status: c.status,
        overall:
          (c.findingsJson as { overall?: 'CONCORDANT' | 'DIVERGENT' | 'NON_VERIFIABLE' } | null)
            ?.overall ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      isCounterVerification: isControl,
      allowedActions: actions,
    };
  }
}
