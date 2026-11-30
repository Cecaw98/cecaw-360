// Contre-vérifications indépendantes (§4.19, F-014, F-015, D-022, D-024).
// - Créée depuis un rapport SOUMIS ; réalisée sur la PWA comme toute mission (GPS ponctuel,
//   hors connexion) par un contrôleur qui n'est ni l'auteur ni l'agent de la mission contrôlée ;
// - à la soumission du rapport de contrôle, la comparaison est calculée par la règle partagée
//   et ENREGISTRÉE À PART : le rapport initial n'est jamais modifié (seule sa revue passe à
//   COUNTER_VERIFIED, dimension distincte du contenu, D-004) ;
// - la gravité des écarts est fixée par l'encadrement, jamais déduite.
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  type ComparisonResult,
  type DiscrepancyQualifyInput,
  type FormPayload,
  type VerificationCreateInput,
  type VerificationDetail,
  type VerificationListQuery,
  type VerificationSummary,
  compareFindings,
  doualaDayKey,
  getForm,
  needsQualification,
  presenceOf,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { canonicalJson, sha256 } from '../../lib/hash.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { restrictAgencyFilter } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import type { MissionsRepository } from '../missions/missions.repository.js';
import {
  assertEligibleVerifier,
  assertVerificationAccess,
  canOnVerification,
  excludedVerifiers,
  verificationAgencies,
} from './verifications.policy.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

const COUNTER_VERIFICATION_TYPE = 'COUNTER_VERIFICATION';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Comparaison stockée dans findingsJson (instantané figé à la soumission). */
interface StoredFindings extends ComparisonResult {
  controlledForm: { code: string; version: number };
  computedAt: string;
}

const cvInclude = {
  originalMission: {
    select: {
      id: true,
      reference: true,
      title: true,
      agencyId: true,
      agency: { select: { id: true, name: true } },
    },
  },
  originalReport: {
    select: {
      id: true,
      authorId: true,
      immutableHash: true,
      versions: { where: { kind: 'INITIAL' }, select: { hash: true, payloadJson: true } },
    },
  },
  verificationMission: {
    select: {
      id: true,
      reference: true,
      status: true,
      scheduledStartAt: true,
      description: true,
      plannedById: true,
      reports: { select: { id: true, authorId: true } },
    },
  },
  discrepancies: true,
} as const;
type CvRow = Prisma.CounterVerificationGetPayload<{ include: typeof cvInclude }>;

export class VerificationsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly missions: MissionsRepository,
    private readonly audit: AuditService,
  ) {}

  // ----------------------------------------------------------------- création (F-014)

  async create(tx: Tx, user: AuthUser, input: VerificationCreateInput, meta: Meta) {
    const report = await tx.report.findUnique({
      where: { id: input.originalReportId },
      include: {
        mission: { include: { missionType: true } },
        formTemplate: { select: { code: true } },
      },
    });
    // Rapport hors du périmètre de création : 404, sans révéler son existence.
    if (!report || !canOnVerification(user, 'create', report.mission.agencyId))
      throw notFound('Rapport introuvable ou hors de votre périmètre.');
    if (report.status !== 'SUBMITTED')
      throw new AppError('BUSINESS_RULE', 'Seul un rapport soumis peut être contre-vérifié.');
    if (report.mission.missionType.domain === 'CONTROL')
      throw new AppError(
        'BUSINESS_RULE',
        'Une contre-vérification ne se contre-vérifie pas : contrôlez le rapport d’origine.',
      );
    const open = await tx.counterVerification.findFirst({
      where: { originalReportId: report.id, status: 'DRAFT' },
      include: { verificationMission: { select: { status: true } } },
    });
    if (open && open.verificationMission?.status !== 'CANCELLED') {
      throw new AppError('CONFLICT', 'Une contre-vérification de ce rapport est déjà en cours.', {
        verificationId: open.id,
      });
    }
    await assertEligibleVerifier(
      tx,
      input.assignedToId,
      report.mission.agencyId,
      excludedVerifiers(report),
    );

    const type = await tx.missionType.findUnique({ where: { code: COUNTER_VERIFICATION_TYPE } });
    if (!type || !type.active)
      throw new AppError('BUSINESS_RULE', 'Type de mission « Contre-vérification » inactif.');

    const o = report.mission;
    const locationId = await this.referenceLocationId(tx, o);
    const start = new Date(input.scheduledStartAt);
    const now = new Date();
    const reference = await this.missions.nextReference(
      tx,
      Number(doualaDayKey(start).slice(0, 4)),
    );
    const mission = await tx.mission.create({
      data: {
        reference,
        missionTypeId: type.id,
        title: `Contre-vérification ${o.reference}`,
        description: input.instructions ?? null,
        agencyId: o.agencyId,
        zoneId: o.zoneId,
        targetType: 'MISSION',
        targetId: o.id,
        // Même lieu de référence que la mission contrôlée : les deux positions sont comparables.
        locationId,
        assignedToId: input.assignedToId,
        plannedById: user.id,
        createdById: user.id,
        parentMissionId: o.id,
        scheduledStartAt: start,
        scheduledEndAt: new Date(input.scheduledEndAt),
        priority: input.priority,
        status: 'ASSIGNED',
      },
    });
    await tx.missionStatusHistory.createMany({
      data: [
        {
          missionId: mission.id,
          fromStatus: null,
          toStatus: 'PLANNED',
          action: 'plan',
          reason: `Contre-vérification du rapport de la mission ${o.reference}`,
          changedById: user.id,
          changedAt: now,
        },
        {
          missionId: mission.id,
          fromStatus: 'PLANNED',
          toStatus: 'ASSIGNED',
          action: 'assign',
          changedById: user.id,
          changedAt: now,
        },
      ],
    });
    await tx.missionAssignment.create({
      data: {
        missionId: mission.id,
        agentId: input.assignedToId,
        assignedById: user.id,
        assignedAt: now,
      },
    });
    const cv = await tx.counterVerification.create({
      data: {
        originalMissionId: o.id,
        originalReportId: report.id,
        verificationMissionId: mission.id,
        supervisorId: input.assignedToId,
        status: 'DRAFT',
      },
    });
    // D-021 : notification d'événement « contre-vérification à réaliser ».
    await tx.notification.create({
      data: {
        recipientId: input.assignedToId,
        type: 'COUNTER_VERIFICATION_ASSIGNED',
        title: 'Contre-vérification à réaliser',
        message: `Mission ${reference} : contre-vérification de la mission ${o.reference}.`,
        relatedEntityType: 'Mission',
        relatedEntityId: mission.id,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'COUNTER_VERIFICATION_CREATED',
      entityType: 'CounterVerification',
      entityId: cv.id,
      agencyId: o.agencyId,
      after: {
        originalReportId: report.id,
        originalMission: o.reference,
        verificationMission: reference,
        verifierId: input.assignedToId,
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return this.detail(user, cv.id, tx);
  }

  /** Lieu de référence de la mission contrôlée (même règle que la cohérence du rapport). */
  private async referenceLocationId(
    db: Db,
    mission: { locationId: string | null; targetId: string; agencyId: string },
  ) {
    if (mission.locationId) return mission.locationId;
    const loc = await db.location.findFirst({
      where: {
        ownerId: mission.targetId,
        agencyId: mission.agencyId,
        active: true,
        latitude: { not: null },
      },
      orderBy: [{ verificationStatus: 'desc' }, { createdAt: 'asc' }],
      select: { id: true },
    });
    return loc?.id ?? null;
  }

  /** Personnes habilitées et indépendantes pour contrôler un rapport (sélecteur du web). */
  async eligibleVerifiers(user: AuthUser, reportId: string) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: { mission: { select: { agencyId: true, assignedToId: true } } },
    });
    if (!report || !canOnVerification(user, 'create', report.mission.agencyId))
      throw notFound('Rapport introuvable ou hors de votre périmètre.');
    const excluded = excludedVerifiers(report);
    const now = new Date();
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        archivedAt: null,
        id: { notIn: excluded },
        agencyScopes: {
          some: {
            agencyId: report.mission.agencyId,
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
        },
        roles: {
          some: {
            role: {
              permissions: {
                some: { permission: { code: { startsWith: 'verification:execute:' } } },
              },
            },
          },
        },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        roles: { select: { role: { select: { code: true } } } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return users.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`,
      employeeCode: u.employeeCode,
      roles: u.roles.map((r) => r.role.code),
    }));
  }

  // ----------------------------------------------------------------- soumission (F-015)

  /**
   * Appelée DANS la transaction de soumission du rapport d'une mission de contrôle : calcule et
   * enregistre la comparaison. Toute erreur annule la soumission entière.
   */
  async recordFindings(
    tx: Tx,
    input: {
      missionId: string;
      authorId: string;
      payload: FormPayload;
      distanceMeters: number | null;
      performedAt: Date;
      submittedAt: Date;
      meta: Meta;
    },
  ) {
    const cv = await tx.counterVerification.findUnique({
      where: { verificationMissionId: input.missionId },
      include: {
        originalMission: { select: { agencyId: true, assignedToId: true } },
        originalReport: {
          select: {
            id: true,
            authorId: true,
            status: true,
            payloadJson: true,
            distanceMeters: true,
            formVersion: true,
            formTemplate: { select: { code: true } },
          },
        },
      },
    });
    if (!cv) throw new AppError('BUSINESS_RULE', 'Contre-vérification introuvable.');
    if (cv.status !== 'DRAFT')
      throw new AppError('CONFLICT', 'Cette contre-vérification est déjà soumise.');
    // Défense en profondeur : l'affectation l'interdit déjà (§4.19, pas d'auto-contrôle).
    if (
      excludedVerifiers({
        authorId: cv.originalReport.authorId,
        mission: { assignedToId: cv.originalMission.assignedToId },
      }).includes(input.authorId)
    ) {
      throw forbidden('Vous ne pouvez pas contre-vérifier votre propre rapport.');
    }
    const controlled = getForm(cv.originalReport.formTemplate.code, cv.originalReport.formVersion);
    if (!controlled) throw new AppError('INTERNAL_ERROR', 'Formulaire contrôlé introuvable.');

    const maxDistance = await thresholdValue(this.prisma, 'MAX_GPS_DISTANCE_METERS');
    const result = compareFindings({
      controlled,
      original: (cv.originalReport.payloadJson ?? {}) as FormPayload,
      verified: input.payload,
      originalPresence: presenceOf(cv.originalReport.distanceMeters, maxDistance),
      verifiedPresence: presenceOf(input.distanceMeters, maxDistance),
    });
    const findings: StoredFindings = {
      ...result,
      controlledForm: { code: controlled.code, version: controlled.version },
      computedAt: input.submittedAt.toISOString(),
    };
    await tx.verificationDiscrepancy.createMany({
      data: result.rows
        .filter((r) => r.comparable && r.kind)
        .map((r) => ({
          counterVerificationId: cv.id,
          fieldCode: r.fieldCode,
          kind: r.kind!,
          originalValueJson: (r.originalValue ?? null) as Prisma.InputJsonValue,
          verifiedValueJson: (r.verifiedValue ?? null) as Prisma.InputJsonValue,
        })),
    });
    const conclusion =
      typeof input.payload.conclusion === 'string' ? input.payload.conclusion : null;
    const frozen = await tx.counterVerification.updateMany({
      where: { id: cv.id, status: 'DRAFT' },
      data: {
        status: 'SUBMITTED',
        findingsJson: findings as unknown as Prisma.InputJsonValue,
        performedAt: input.performedAt,
        submittedAt: input.submittedAt,
        conclusion,
      },
    });
    if (frozen.count === 0)
      throw new AppError('CONFLICT', 'Cette contre-vérification vient d’être soumise.');
    // Revue du rapport initial (dimension distincte de son contenu figé, D-004).
    await tx.report.update({
      where: { id: cv.originalReport.id },
      data: { verificationStatus: 'COUNTER_VERIFIED' },
    });
    await this.audit.appendWithin(tx, {
      actorId: input.authorId,
      action: 'COUNTER_VERIFICATION_SUBMITTED',
      entityType: 'CounterVerification',
      entityId: cv.id,
      agencyId: cv.originalMission.agencyId,
      after: { overall: result.overall, counts: result.counts, conclusion },
      requestId: input.meta.requestId,
      ipAddress: input.meta.ipAddress,
    });
  }

  // ----------------------------------------------------------------- qualification

  async qualify(
    user: AuthUser,
    id: string,
    fieldCode: string,
    input: DiscrepancyQualifyInput,
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const cv = await tx.counterVerification.findUnique({
        where: { id },
        include: {
          originalMission: { select: { agencyId: true, reference: true } },
          originalReport: { select: { authorId: true } },
          verificationMission: { select: { plannedById: true, reference: true } },
        },
      });
      assertVerificationAccess(
        user,
        'review',
        cv ? { agencyId: cv.originalMission.agencyId } : null,
      );
      const c = cv!;
      if (c.originalReport.authorId === user.id)
        throw forbidden(
          'Vous ne pouvez pas qualifier les écarts constatés sur votre propre rapport.',
        );
      if (c.status !== 'SUBMITTED')
        throw new AppError('BUSINESS_RULE', 'Les écarts se qualifient après la contre-visite.');
      const d = await tx.verificationDiscrepancy.findUnique({
        where: { counterVerificationId_fieldCode: { counterVerificationId: id, fieldCode } },
      });
      if (!d) throw notFound('Écart introuvable.');
      if (!needsQualification(d.kind))
        throw new AppError('BUSINESS_RULE', 'Un point concordant n’a pas de gravité à fixer.');
      const now = new Date();
      await tx.verificationDiscrepancy.update({
        where: { id: d.id },
        data: {
          severity: input.severity,
          comment: input.comment ?? null,
          qualifiedById: user.id,
          qualifiedAt: now,
        },
      });
      // D-021 : notification d'un écart de gravité élevée (une seule fois par passage à HIGH).
      if (input.severity === 'HIGH' && d.severity !== 'HIGH') {
        const chiefs = await tx.user.findMany({
          where: {
            active: true,
            roles: { some: { role: { code: 'CHEF_AGENCE' } } },
            agencyScopes: { some: { agencyId: c.originalMission.agencyId } },
          },
          select: { id: true },
        });
        const recipients = new Set(
          [...chiefs.map((u) => u.id), c.verificationMission?.plannedById].filter(
            (x): x is string => !!x && x !== user.id,
          ),
        );
        if (recipients.size > 0) {
          await tx.notification.createMany({
            data: [...recipients].map((recipientId) => ({
              recipientId,
              type: 'DISCREPANCY_HIGH',
              title: 'Écart de gravité élevée',
              message: `Contre-vérification de la mission ${c.originalMission.reference} : écart de gravité élevée à examiner.`,
              relatedEntityType: 'CounterVerification',
              relatedEntityId: id,
            })),
          });
        }
      }
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'DISCREPANCY_QUALIFIED',
        entityType: 'CounterVerification',
        entityId: id,
        agencyId: c.originalMission.agencyId,
        before: { fieldCode, severity: d.severity, comment: d.comment },
        after: { fieldCode, severity: input.severity, comment: input.comment ?? null },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.detail(user, id, tx);
    });
  }

  // ----------------------------------------------------------------- lecture

  async list(user: AuthUser, q: VerificationListQuery) {
    const allowed = verificationAgencies(user, 'read');
    if (allowed.length === 0) throw forbidden();
    const agencies = restrictAgencyFilter(allowed, q.agencyId ? [q.agencyId] : undefined);
    const where: Prisma.CounterVerificationWhereInput = {
      originalMission: { agencyId: { in: agencies } },
      ...(q.status ? { status: q.status } : {}),
      ...(q.originalReportId ? { originalReportId: q.originalReportId } : {}),
      ...(q.overall ? { findingsJson: { path: ['overall'], equals: q.overall } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.counterVerification.findMany({
        where,
        include: cvInclude,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.counterVerification.count({ where }),
    ]);
    const names = await this.names(
      rows.flatMap((r) => [r.originalReport.authorId, r.supervisorId]),
    );
    return {
      items: rows.map((r) => this.summary(r, names)),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async detail(user: AuthUser, id: string, db: Db = this.prisma): Promise<VerificationDetail> {
    const row = await db.counterVerification.findUnique({ where: { id }, include: cvInclude });
    assertVerificationAccess(user, 'read', row ? { agencyId: row.originalMission.agencyId } : null);
    const r = row!;
    const names = await this.names([r.originalReport.authorId, r.supervisorId], db);
    const findings = r.findingsJson as StoredFindings | null;
    const byField = new Map(r.discrepancies.map((d) => [d.fieldCode, d]));
    const initial = r.originalReport.versions[0];
    const actions: string[] = [];
    if (
      r.status === 'SUBMITTED' &&
      r.originalReport.authorId !== user.id &&
      canOnVerification(user, 'review', r.originalMission.agencyId)
    )
      actions.push('qualify');
    return {
      ...this.summary(r, names),
      instructions: r.verificationMission?.description ?? null,
      verificationReportId:
        r.verificationMission?.reports.find((x) => x.authorId === r.supervisorId)?.id ?? null,
      performedAt: iso(r.performedAt),
      originalReportHash: r.originalReport.immutableHash,
      originalReportHashVerified: initial
        ? sha256(canonicalJson(initial.payloadJson)) === initial.hash &&
          initial.hash === r.originalReport.immutableHash
        : null,
      comparison: (findings?.rows ?? []).map((row) => {
        const d = byField.get(row.fieldCode);
        return {
          fieldCode: row.fieldCode,
          label: row.label,
          section: row.section,
          comparable: row.comparable,
          kind: row.kind,
          originalDisplay: row.originalDisplay,
          verifiedDisplay: row.verifiedDisplay,
          severity: d?.severity ?? null,
          comment: d?.comment ?? null,
          actionId: d?.actionId ?? null,
        };
      }),
      allowedActions: actions,
    };
  }

  private summary(r: CvRow, names: Map<string, string>): VerificationSummary {
    const findings = r.findingsJson as StoredFindings | null;
    return {
      id: r.id,
      status: r.status,
      overall: findings?.overall ?? null,
      conclusion: r.conclusion,
      agency: r.originalMission.agency,
      originalMission: {
        id: r.originalMission.id,
        reference: r.originalMission.reference,
        title: r.originalMission.title,
      },
      originalReportId: r.originalReport.id,
      verificationMission: r.verificationMission
        ? {
            id: r.verificationMission.id,
            reference: r.verificationMission.reference,
            status: r.verificationMission.status,
            scheduledStartAt: iso(r.verificationMission.scheduledStartAt),
          }
        : null,
      originalAuthor: {
        id: r.originalReport.authorId,
        name: names.get(r.originalReport.authorId) ?? '—',
      },
      verifier: { id: r.supervisorId, name: names.get(r.supervisorId) ?? '—' },
      counts: findings?.counts ?? null,
      toQualify: r.discrepancies.filter((d) => needsQualification(d.kind) && !d.severity).length,
      createdAt: r.createdAt.toISOString(),
      submittedAt: iso(r.submittedAt),
    };
  }

  private async names(ids: string[], db: Db = this.prisma) {
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
  }
}
