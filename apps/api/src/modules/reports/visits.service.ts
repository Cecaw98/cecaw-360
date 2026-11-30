// Démarrage (check-in) et fin (check-out) de visite : positions GPS PONCTUELLES (règle 4),
// trois horodatages distincts (règle 5). Aucune capture continue n'est possible par l'API.
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  type MissionStartInput,
  type VisitCheckOutInput,
  checkMissionTransition,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import { assertExecutionAccess } from '../missions/missions.policy.js';

type Tx = Prisma.TransactionClient;
export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

export class VisitsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  /** POST /missions/:id/start — démarre la mission et crée la visite avec sa capture d'arrivée. */
  async start(tx: Tx, user: AuthUser, missionId: string, input: MissionStartInput, meta: Meta) {
    const receivedAt = new Date();
    const m = await tx.mission.findUnique({
      where: { id: missionId },
      include: { missionType: true },
    });
    assertExecutionAccess(user, m, 'Seul l’agent affecté peut démarrer la mission.');
    const check = checkMissionTransition({ from: m!.status, action: 'start' });
    if (!check.ok) throw new AppError('ILLEGAL_TRANSITION', check.message);
    if (check.transition.requiresSpontaneousAuthorization && !m!.missionType.spontaneousAllowed) {
      throw new AppError(
        'BUSINESS_RULE',
        'Cette sortie spontanée doit d’abord être affectée par un superviseur (D-013).',
      );
    }
    const startedAtDevice = new Date(input.startedAtDevice);
    const updated = await tx.mission.updateMany({
      where: { id: missionId, status: m!.status },
      data: { status: 'IN_PROGRESS', startedAt: startedAtDevice },
    });
    if (updated.count === 0)
      throw new AppError('CONFLICT', 'La mission a changé de statut entre-temps.');
    const visit = await tx.visit.create({
      data: {
        missionId,
        agentId: user.id,
        checkInAtDevice: startedAtDevice,
        checkInReceivedAtServer: receivedAt,
        checkInLatitude: input.gps?.latitude ?? null,
        checkInLongitude: input.gps?.longitude ?? null,
        checkInAccuracyMeters: input.gps?.accuracyMeters ?? null,
        checkInGpsUnavailableReason: input.gpsUnavailableReason ?? null,
        offlineFlag: input.offline,
        deviceId: input.deviceId ?? null,
      },
    });
    await tx.missionStatusHistory.create({
      data: {
        missionId,
        fromStatus: m!.status,
        toStatus: 'IN_PROGRESS',
        action: 'start',
        changedById: user.id,
        changedAt: receivedAt,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'VISIT_STARTED',
      entityType: 'Visit',
      entityId: visit.id,
      agencyId: m!.agencyId,
      after: {
        missionId,
        gps: input.gps ? 'CAPTURED' : 'UNAVAILABLE',
        gpsUnavailableReason: input.gpsUnavailableReason ?? null,
        offline: input.offline,
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      deviceId: input.deviceId ?? null,
    });
    return this.present(visit);
  }

  /** POST /visits/:id/check-out — fin de visite avec capture ponctuelle de départ. */
  async checkOut(tx: Tx, user: AuthUser, visitId: string, input: VisitCheckOutInput, meta: Meta) {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
      include: { mission: { include: { missionType: { select: { domain: true } } } } },
    });
    if (!visit) throw notFound('Visite introuvable ou hors de votre périmètre.');
    assertExecutionAccess(user, visit.mission, 'Seul l’agent de la visite peut la terminer.');
    if (visit.agentId !== user.id) throw forbidden('Seul l’agent de la visite peut la terminer.');
    if (visit.checkOutAtDevice) throw new AppError('CONFLICT', 'La visite est déjà terminée.');
    if (visit.mission.status !== 'IN_PROGRESS') {
      throw new AppError(
        'CONFLICT',
        'La mission n’est plus en cours : la visite ne peut pas être terminée.',
      );
    }
    const endedAt = new Date(input.endedAtDevice);
    const updated = await tx.visit.update({
      where: { id: visitId },
      data: {
        checkOutAtDevice: endedAt,
        checkOutReceivedAtServer: new Date(),
        checkOutLatitude: input.gps?.latitude ?? null,
        checkOutLongitude: input.gps?.longitude ?? null,
        checkOutAccuracyMeters: input.gps?.accuracyMeters ?? null,
        checkOutGpsUnavailableReason: input.gpsUnavailableReason ?? null,
        offlineFlag: visit.offlineFlag || input.offline,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'VISIT_ENDED',
      entityType: 'Visit',
      entityId: visitId,
      agencyId: visit.mission.agencyId,
      after: { gps: input.gps ? 'CAPTURED' : 'UNAVAILABLE', offline: input.offline },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return this.present(updated);
  }

  present(v: Prisma.VisitGetPayload<object>) {
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    return {
      id: v.id,
      missionId: v.missionId,
      checkInAtDevice: iso(v.checkInAtDevice),
      checkInReceivedAtServer: iso(v.checkInReceivedAtServer),
      checkOutAtDevice: iso(v.checkOutAtDevice),
      checkOutReceivedAtServer: iso(v.checkOutReceivedAtServer),
      checkInGps:
        v.checkInLatitude !== null && v.checkInLongitude !== null
          ? {
              latitude: v.checkInLatitude,
              longitude: v.checkInLongitude,
              accuracyMeters: v.checkInAccuracyMeters ?? 0,
            }
          : null,
      checkOutGps:
        v.checkOutLatitude !== null && v.checkOutLongitude !== null
          ? {
              latitude: v.checkOutLatitude,
              longitude: v.checkOutLongitude,
              accuracyMeters: v.checkOutAccuracyMeters ?? 0,
            }
          : null,
      checkInGpsUnavailableReason: v.checkInGpsUnavailableReason,
      checkOutGpsUnavailableReason: v.checkOutGpsUnavailableReason,
      offline: v.offlineFlag,
    };
  }

  findVisitOfMission(missionId: string) {
    return this.prisma.visit.findUnique({ where: { missionId } });
  }
}
