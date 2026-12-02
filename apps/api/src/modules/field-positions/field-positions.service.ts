// Positions ponctuelles des agents (D-042, lot E).
// Règle 4 : aucune collecte nouvelle. Ce service ne lit que les relevés ponctuels déjà
// enregistrés par l'activité terrain (début et fin de visite, photos de preuve), filtrés par les
// agences de l'utilisateur ; il n'existe aucune position entre deux relevés.
// Chaque consultation est journalisée (consultation de données de localisation du personnel).
import { Prisma, type PrismaClient } from '@cecaw/database';
import {
  FIELD_POSITIONS_NOTICE,
  ITINERARY_MAX_POINTS,
  ITINERARY_NOTICE,
  THRESHOLDS,
  type FieldPoint,
  type ItineraryQuery,
  type ItineraryResponse,
  type LatestPositionsQuery,
  type LatestPositionsResponse,
  buildItinerary,
  grantedScope,
} from '@cecaw/shared';
import { forbidden, notFound } from '../../lib/errors.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';

interface Meta {
  requestId: string;
  ipAddress: string | null;
}

interface Row {
  agent_id: string;
  source: FieldPoint['source'];
  latitude: number;
  longitude: number;
  accuracy: number | null;
  at: Date;
  received: Date | null;
  mission_id: string;
  mission_ref: string;
  device_id: string | null;
}

const toPoint = (r: Row): FieldPoint => ({
  source: r.source,
  latitude: r.latitude,
  longitude: r.longitude,
  accuracyMeters: r.accuracy,
  recordedAtDevice: r.at.toISOString(),
  receivedAtServer: r.received?.toISOString() ?? null,
  missionId: r.mission_id,
  missionReference: r.mission_ref,
  deviceId: r.device_id,
});

export class FieldPositionsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private agencies(user: AuthUser, agencyId?: string) {
    const scope = grantedScope(user.permissions, 'field_position', 'read');
    if (!scope) throw forbidden('Votre profil ne permet pas de consulter les positions.');
    const all = accessibleAgencyIds(user, scope);
    if (agencyId && !all.includes(agencyId))
      throw forbidden('Cette agence est hors de votre périmètre.');
    return agencyId ? [agencyId] : all;
  }

  /**
   * Relevés ponctuels de la période, missions des agences autorisées uniquement : un agent
   * transverse n'expose jamais son activité dans une agence hors du périmètre du lecteur.
   */
  private points(agencyIds: string[], from: Date, to: Date, agentId: string | null) {
    const agent = (col: string) =>
      agentId ? Prisma.sql`AND ${Prisma.raw(col)} = ${agentId}::uuid` : Prisma.empty;
    return Prisma.sql`
      SELECT v."agentId" AS agent_id, 'VISIT_CHECK_IN' AS source,
             v."checkInLatitude" AS latitude, v."checkInLongitude" AS longitude,
             v."checkInAccuracyMeters" AS accuracy, v."checkInAtDevice" AS at,
             v."checkInReceivedAtServer" AS received, m.id AS mission_id,
             m.reference AS mission_ref, v."deviceId" AS device_id
        FROM "Visit" v JOIN "Mission" m ON m.id = v."missionId"
       WHERE m."agencyId" = ANY(${agencyIds}::uuid[]) ${agent('v."agentId"')}
         AND v."checkInLatitude" IS NOT NULL AND v."checkInLongitude" IS NOT NULL
         AND v."checkInAtDevice" >= ${from} AND v."checkInAtDevice" < ${to}
      UNION ALL
      SELECT v."agentId", 'VISIT_CHECK_OUT', v."checkOutLatitude", v."checkOutLongitude",
             v."checkOutAccuracyMeters", v."checkOutAtDevice", v."checkOutReceivedAtServer",
             m.id, m.reference, v."deviceId"
        FROM "Visit" v JOIN "Mission" m ON m.id = v."missionId"
       WHERE m."agencyId" = ANY(${agencyIds}::uuid[]) ${agent('v."agentId"')}
         AND v."checkOutLatitude" IS NOT NULL AND v."checkOutLongitude" IS NOT NULL
         AND v."checkOutAtDevice" >= ${from} AND v."checkOutAtDevice" < ${to}
      UNION ALL
      SELECT e."uploadedById", 'EVIDENCE_PHOTO', e.latitude, e.longitude, e."accuracyMeters",
             e."capturedAtDevice", e."uploadedAtServer", m.id, m.reference, NULL::text
        FROM "Evidence" e
        LEFT JOIN "Visit" ev ON ev.id = e."visitId"
        LEFT JOIN "Report" r ON r.id = e."reportId"
        JOIN "Mission" m ON m.id = COALESCE(ev."missionId", r."missionId")
       WHERE m."agencyId" = ANY(${agencyIds}::uuid[]) ${agent('e."uploadedById"')}
         AND e.latitude IS NOT NULL AND e.longitude IS NOT NULL
         AND e."capturedAtDevice" >= ${from} AND e."capturedAtDevice" < ${to}`;
  }

  private async agentsInfo(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        agency: { select: { name: true } },
      },
    });
    return new Map(
      users.map((u) => [
        u.id,
        {
          id: u.id,
          name: `${u.lastName} ${u.firstName}`,
          employeeCode: u.employeeCode,
          agencyName: u.agency?.name ?? null,
        },
      ]),
    );
  }

  async agents(user: AuthUser, agencyId: string | undefined, meta: Meta) {
    const ids = this.agencies(user, agencyId);
    const now = new Date();
    const rows = await this.prisma.user.findMany({
      where: {
        OR: [
          { agencyId: { in: ids } },
          {
            agencyScopes: {
              some: {
                agencyId: { in: ids },
                validFrom: { lte: now },
                OR: [{ validTo: null }, { validTo: { gt: now } }],
              },
            },
          },
        ],
        roles: {
          some: {
            role: {
              permissions: { some: { permission: { code: { startsWith: 'mission:start:' } } } },
            },
          },
        },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        agency: { select: { name: true } },
      },
      orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    await this.audit.append({
      actorId: user.id,
      action: 'FIELD_AGENTS_READ',
      entityType: 'User',
      after: { agents: rows.length },
      ...meta,
    });
    return {
      items: rows.map((u) => ({
        id: u.id,
        name: `${u.lastName} ${u.firstName}`,
        employeeCode: u.employeeCode,
        agencyName: u.agency?.name ?? null,
      })),
      truncated: rows.length === 500,
    };
  }

  async latest(
    user: AuthUser,
    q: LatestPositionsQuery,
    meta: Meta,
  ): Promise<LatestPositionsResponse> {
    const agencyIds = this.agencies(user, q.agencyId);
    const now = new Date();
    const days = q.days ?? (await thresholdValue(this.prisma, 'FIELD_POSITION_LOOKBACK_DAYS'));
    const from = new Date(now.getTime() - days * 86_400_000);
    // Tolérance d'une heure sur l'horloge du terminal (jamais un rejet : signalement seul).
    const to = new Date(now.getTime() + 3_600_000);
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT DISTINCT ON (agent_id, device_id) * FROM (${this.points(agencyIds, from, to, null)}) p
       ORDER BY agent_id, device_id, at DESC, source ASC`;
    const agents = await this.agentsInfo(rows.map((r) => r.agent_id));
    const devices = await this.prisma.deviceRegistration.findMany({
      where: { userId: { in: rows.map((r) => r.agent_id) }, revokedAt: null },
      orderBy: { lastSeenAt: { sort: 'desc', nulls: 'last' } },
    });
    const staleAfter = await thresholdValue(this.prisma, 'FIELD_POSITION_STALE_MINUTES');
    const setting = await this.prisma.thresholdSetting.findUnique({
      where: { code: 'FIELD_POSITION_STALE_MINUTES' },
    });
    const items = rows
      .filter((r) => agents.has(r.agent_id))
      .map((r) => {
        const own = devices.filter((d) => d.userId === r.agent_id);
        const device = own.find((d) => d.deviceId === r.device_id) ?? null;
        const ageMinutes = Math.max(0, Math.round((now.getTime() - r.at.getTime()) / 60_000));
        return {
          agent: agents.get(r.agent_id)!,
          device: device
            ? {
                deviceId: device.deviceId,
                deviceName: device.deviceName,
                platform: device.platform,
                lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
              }
            : null,
          position: toPoint(r),
          ageMinutes,
          stale: ageMinutes > staleAfter,
        };
      })
      .sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'fr'));
    await this.audit.append({
      actorId: user.id,
      action: 'FIELD_POSITIONS_READ',
      entityType: 'FieldPosition',
      entityId: null,
      agencyId: q.agencyId ?? null,
      after: { agents: items.length, days },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return {
      notice: FIELD_POSITIONS_NOTICE,
      staleAfterMinutes: staleAfter,
      staleProvisional: setting?.provisional ?? THRESHOLDS.FIELD_POSITION_STALE_MINUTES.provisional,
      generatedAt: now.toISOString(),
      items,
    };
  }

  async itinerary(user: AuthUser, q: ItineraryQuery, meta: Meta): Promise<ItineraryResponse> {
    const agencyIds = this.agencies(user, q.agencyId);
    const from = new Date(q.from);
    const to = new Date(q.to);
    // L'agent doit relever du périmètre : agence de rattachement ou mission dans une agence
    // autorisée. Sinon 404, sans révéler l'existence du compte.
    const agent = await this.prisma.user.findUnique({
      where: { id: q.agentId },
      select: { id: true, agencyId: true },
    });
    const related =
      agent &&
      ((agent.agencyId && agencyIds.includes(agent.agencyId)) ||
        (await this.prisma.userAgencyScope.count({
          where: {
            userId: agent.id,
            agencyId: { in: agencyIds },
            validFrom: { lte: new Date() },
            OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          },
        })) > 0 ||
        (await this.prisma.mission.count({
          where: { assignedToId: agent.id, agencyId: { in: agencyIds } },
        })) > 0);
    if (!related) throw notFound('Agent introuvable ou hors de votre périmètre.');
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT * FROM (${this.points(agencyIds, from, to, q.agentId)}) p
       ORDER BY at ASC, source ASC, mission_id ASC, device_id ASC LIMIT ${ITINERARY_MAX_POINTS + 1}`;
    const truncated = rows.length > ITINERARY_MAX_POINTS;
    const built = buildItinerary(rows.slice(0, ITINERARY_MAX_POINTS).map(toPoint));
    const [visits] = await this.prisma.$queryRaw<{ total: bigint; without_gps: bigint }[]>`
      SELECT count(*) AS total, count(*) FILTER (WHERE (v."checkInLatitude" IS NULL OR v."checkInLongitude" IS NULL) AND (v."checkOutLatitude" IS NULL OR v."checkOutLongitude" IS NULL)) AS without_gps
        FROM "Visit" v JOIN "Mission" m ON m.id = v."missionId"
       WHERE v."agentId" = ${q.agentId}::uuid AND m."agencyId" = ANY(${agencyIds}::uuid[])
         AND v."checkInAtDevice" >= ${from} AND v."checkInAtDevice" < ${to}`;
    const info = (await this.agentsInfo([q.agentId])).get(q.agentId)!;
    await this.audit.append({
      actorId: user.id,
      action: 'FIELD_ITINERARY_READ',
      entityType: 'User',
      entityId: q.agentId,
      agencyId: agent!.agencyId,
      after: { from: q.from, to: q.to, points: built.points.length },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return {
      notice: ITINERARY_NOTICE,
      agent: info,
      period: { from: from.toISOString(), to: to.toISOString() },
      points: built.points,
      summary: {
        points: built.points.length,
        visits: Number(visits?.total ?? 0),
        visitsWithoutGps: Number(visits?.without_gps ?? 0),
        straightLineMeters: built.straightLineMeters,
        first: built.points[0]?.recordedAtDevice ?? null,
        last: built.points.at(-1)?.recordedAtDevice ?? null,
        truncated,
      },
    };
  }
}
