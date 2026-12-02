import type {
  ClientPlacesCreate,
  GuaranteeCreateParsed,
  GuarantorCreateParsed,
} from '@cecaw/shared';
// Prospects et lieux saisis sur le terrain (scénario 1, F-013, §3.6).
// - Lieux polymorphiques : le propriétaire est validé et son agence impose celle du lieu ;
// - toute modification d'un lieu est motivée et historisée (LocationHistory, ajout seul) ;
// - la vérification d'un lieu (VERIFIED) relève de l'encadrement (portée AGENCY).
import type { Prisma, PrismaClient } from '@cecaw/database';
import { type ProspectCreateInput, grantedScope } from '@cecaw/shared';
import { z } from 'zod';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
interface Meta {
  requestId: string;
  ipAddress: string | null;
}

const locationSelect = {
  id: true,
  ownerType: true,
  ownerId: true,
  agencyId: true,
  locationType: true,
  description: true,
  addressText: true,
  neighborhood: true,
  city: true,
  latitude: true,
  longitude: true,
  accuracyMeters: true,
  verificationStatus: true,
  verifiedAt: true,
  updatedAt: true,
} as const;

interface LocationInput {
  locationType: Prisma.LocationCreateInput['locationType'];
  description?: string;
  addressText: string;
  neighborhood?: string;
  city?: string;
  gps?: { latitude: number; longitude: number; accuracyMeters: number; capturedAtDevice: string };
}

export class FieldService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  /** Propriétaire d'un lieu, s'il est accessible à l'utilisateur pour l'action donnée. */
  private async ownerFor(
    db: Db,
    user: AuthUser,
    ownerType: 'CLIENT' | 'PROSPECT' | 'GUARANTEE' | 'GUARANTOR',
    ownerId: string,
    action: 'read' | 'create' | 'update',
  ) {
    const scope = grantedScope(user.permissions, 'location', action);
    if (!scope) throw forbidden();
    let owner: {
      agencyId: string;
      assignedAgentId: string | null;
      createdById?: string | null;
      clientId?: string;
    } | null = null;
    if (ownerType === 'CLIENT') {
      const c = await db.clientReference.findUnique({
        where: { id: ownerId },
        select: { id: true, agencyId: true, assignedAgentId: true },
      });
      if (c) owner = { ...c, clientId: c.id };
    } else if (ownerType === 'PROSPECT')
      owner = await db.prospect.findUnique({
        where: { id: ownerId },
        select: { agencyId: true, assignedAgentId: true, createdById: true },
      });
    else {
      const include = {
        loan: {
          select: {
            agencyId: true,
            client: { select: { id: true, agencyId: true, assignedAgentId: true } },
          },
        },
      } as const;
      const ref =
        ownerType === 'GUARANTEE'
          ? await db.guaranteeReference.findUnique({ where: { id: ownerId }, include })
          : await db.guarantorReference.findUnique({ where: { id: ownerId }, include });
      const gs = grantedScope(user.permissions, 'guarantee', 'read');
      const ls = grantedScope(user.permissions, 'loan', 'read');
      if (
        ref &&
        gs &&
        ls &&
        ref.loan.agencyId === ref.loan.client.agencyId &&
        accessibleAgencyIds(user, gs).includes(ref.loan.agencyId) &&
        accessibleAgencyIds(user, ls).includes(ref.loan.agencyId)
      )
        owner = {
          agencyId: ref.loan.agencyId,
          assignedAgentId: ref.loan.client.assignedAgentId,
          clientId: ref.loan.client.id,
        };
    }
    const mine = !!owner && (owner.assignedAgentId === user.id || owner.createdById === user.id);
    if (
      !owner ||
      !accessibleAgencyIds(user, scope).includes(owner.agencyId) ||
      (scope === 'OWN' && !mine)
    )
      throw notFound('Propriétaire du lieu introuvable ou hors de votre périmètre.');
    return { agencyId: owner.agencyId, scope, clientId: owner.clientId, mine };
  }

  private async createLocationIn(
    tx: Tx,
    user: AuthUser,
    ownerType: 'CLIENT' | 'PROSPECT' | 'GUARANTEE' | 'GUARANTOR',
    ownerId: string,
    agencyId: string,
    input: LocationInput,
    meta: Meta,
  ) {
    // Une position captée sur place par l'agent rend le lieu « visité », jamais « vérifié » d'office.
    const location = await tx.location.create({
      data: {
        ownerType,
        ownerId,
        agencyId,
        locationType: input.locationType,
        description: input.description ?? null,
        addressText: input.addressText,
        neighborhood: input.neighborhood ?? null,
        city: input.city ?? null,
        latitude: input.gps?.latitude ?? null,
        longitude: input.gps?.longitude ?? null,
        accuracyMeters: input.gps?.accuracyMeters ?? null,
        verificationStatus: input.gps ? 'VISITED' : 'DECLARED',
        createdById: user.id,
      },
      select: locationSelect,
    });
    await tx.locationHistory.create({
      data: {
        locationId: location.id,
        newLatitude: location.latitude,
        newLongitude: location.longitude,
        accuracyMeters: location.accuracyMeters,
        newStatus: location.verificationStatus,
        reason: input.gps ? 'Création avec position captée sur place' : 'Création sur déclaration',
        changedById: user.id,
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'LOCATION_CREATED',
      entityType: 'Location',
      entityId: location.id,
      agencyId,
      after: { ownerType, ownerId, status: location.verificationStatus, gps: !!input.gps },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return location;
  }

  // ----------------------------------------------------------------- prospects

  async createProspect(tx: Tx, user: AuthUser, input: ProspectCreateInput, meta: Meta) {
    const scope = grantedScope(user.permissions, 'prospect', 'create');
    if (!scope) throw forbidden();
    if (!accessibleAgencyIds(user, scope).includes(input.agencyId)) {
      throw forbidden('Vous ne pouvez pas créer de prospect pour cette agence.');
    }
    const year = new Date(input.recordedAtDevice).getUTCFullYear();
    const seq = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('prospect_reference_seq') AS n`;
    const prospect = await tx.prospect.create({
      data: {
        reference: `PRO-${year}-${String(seq[0]!.n).padStart(6, '0')}`,
        firstName: input.firstName,
        lastName: input.lastName,
        businessName: input.businessName || null,
        phone: input.phone || null,
        activity: input.activity || null,
        interest: input.interest || null,
        agencyId: input.agencyId,
        assignedAgentId: user.id,
        createdById: user.id,
        status: 'NEW',
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'PROSPECT_CREATED',
      entityType: 'Prospect',
      entityId: prospect.id,
      agencyId: input.agencyId,
      after: { reference: prospect.reference, recordedAtDevice: input.recordedAtDevice },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    const locations = [];
    for (const place of input.locations ?? (input.location ? [input.location] : [])) {
      locations.push(
        await this.createLocationIn(tx, user, 'PROSPECT', prospect.id, input.agencyId, place, meta),
      );
    }
    return {
      id: prospect.id,
      reference: prospect.reference,
      firstName: prospect.firstName,
      lastName: prospect.lastName,
      businessName: prospect.businessName,
      status: prospect.status,
      agencyId: prospect.agencyId,
      location: locations[0] ?? null,
      locations,
    };
  }

  async updateProspect(user: AuthUser, id: string, input: Record<string, unknown>, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const scope = grantedScope(user.permissions, 'prospect', 'update');
      const p = await tx.prospect.findUnique({ where: { id } });
      const mine = p && (p.assignedAgentId === user.id || p.createdById === user.id);
      if (
        !scope ||
        !p ||
        !accessibleAgencyIds(user, scope).includes(p.agencyId) ||
        (scope === 'OWN' && !mine)
      ) {
        throw notFound('Prospect introuvable ou hors de votre périmètre.');
      }
      if (p.status === 'CONVERTED')
        throw new AppError('BUSINESS_RULE', 'Un prospect converti n’est plus modifiable ici.');
      const updated = await tx.prospect.update({
        where: { id },
        data: input as Prisma.ProspectUpdateInput,
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'PROSPECT_UPDATED',
        entityType: 'Prospect',
        entityId: id,
        agencyId: p.agencyId,
        before: Object.fromEntries(
          Object.keys(input).map((k) => [k, (p as Record<string, unknown>)[k] ?? null]),
        ) as Prisma.InputJsonValue,
        after: input as Prisma.InputJsonValue,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return { id: updated.id, reference: updated.reference, status: updated.status };
    });
  }

  // ----------------------------------------------------------------- lieux

  async createLocation(
    tx: Tx,
    user: AuthUser,
    input: LocationInput & {
      ownerType: 'CLIENT' | 'PROSPECT' | 'GUARANTEE' | 'GUARANTOR';
      ownerId: string;
    },
    meta: Meta,
  ) {
    const { agencyId } = await this.ownerFor(tx, user, input.ownerType, input.ownerId, 'create');
    return this.createLocationIn(tx, user, input.ownerType, input.ownerId, agencyId, input, meta);
  }

  async createClientLocations(
    tx: Tx,
    user: AuthUser,
    clientId: string,
    input: ClientPlacesCreate,
    meta: Meta,
  ) {
    const base = await this.ownerFor(tx, user, 'CLIENT', clientId, 'create');
    const cs = grantedScope(user.permissions, 'client', 'read');
    if (
      !cs ||
      !accessibleAgencyIds(user, cs).includes(base.agencyId) ||
      (cs === 'OWN' && !base.mine)
    )
      throw notFound();
    const items = [];
    for (const place of input.locations) {
      const owner = await this.ownerFor(tx, user, place.ownerType, place.ownerId, 'create');
      if (owner.clientId !== clientId || owner.agencyId !== base.agencyId)
        throw notFound('Ce lieu ne correspond pas au dossier du client sélectionné.');
      items.push(
        await this.createLocationIn(
          tx,
          user,
          place.ownerType,
          place.ownerId,
          owner.agencyId,
          place,
          meta,
        ),
      );
    }
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'CLIENT_LOCATIONS_CREATED',
      entityType: 'ClientReference',
      entityId: clientId,
      agencyId: base.agencyId,
      after: { count: items.length, recordedAtDevice: input.recordedAtDevice },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return { id: clientId, items };
  }

  // ----------------------------------------------------- garanties et cautions (D-041)

  /**
   * Crédit sur lequel l'utilisateur peut déclarer une garantie ou une caution : permission
   * guarantee:create ET lecture du crédit, dans l'agence du crédit ; lieux éventuels soumis à
   * location:create. Hors périmètre : 404, sans révéler l'existence du crédit.
   */
  private async declarableLoan(tx: Tx, user: AuthUser, loanId: string, withPlaces: boolean) {
    const gs = grantedScope(user.permissions, 'guarantee', 'create');
    const ls = grantedScope(user.permissions, 'loan', 'read');
    if (!gs) throw forbidden('Votre profil ne permet pas de déclarer une garantie ou une caution.');
    const loan = await tx.loanReference.findUnique({
      where: { id: loanId },
      select: { id: true, agencyId: true, clientId: true, client: { select: { agencyId: true } } },
    });
    if (
      !loan ||
      !ls ||
      loan.agencyId !== loan.client.agencyId ||
      !accessibleAgencyIds(user, gs).includes(loan.agencyId) ||
      !accessibleAgencyIds(user, ls).includes(loan.agencyId)
    )
      throw notFound('Crédit introuvable ou hors de votre périmètre.');
    if (withPlaces) {
      const ps = grantedScope(user.permissions, 'location', 'create');
      if (!ps || !accessibleAgencyIds(user, ps).includes(loan.agencyId))
        throw forbidden('Votre profil ne permet pas d’enregistrer des lieux pour ce crédit.');
    }
    return loan;
  }

  /** Référence lisible d'une déclaration terrain : CECAW-GA-AAAA-000001 / CECAW-CA-AAAA-000001. */
  private async declaredReference(tx: Tx, kind: 'GA' | 'CA', recordedAtDevice: string) {
    const seq =
      kind === 'GA'
        ? await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('guarantee_declared_seq') AS n`
        : await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('guarantor_declared_seq') AS n`;
    const year = new Date(recordedAtDevice).getUTCFullYear();
    return `CECAW-${kind}-${year}-${String(seq[0]!.n).padStart(6, '0')}`;
  }

  /** Les trois horodatages (règle 5) : terminal, réception serveur, synchronisation hors ligne. */
  private stamps(input: { recordedAtDevice: string; offlineQueued?: boolean }) {
    const now = new Date();
    return {
      recordedAtDevice: new Date(input.recordedAtDevice),
      receivedAtServer: now,
      syncedAtServer: input.offlineQueued ? now : null,
    };
  }

  async createGuarantee(
    tx: Tx,
    user: AuthUser,
    loanId: string,
    input: GuaranteeCreateParsed,
    meta: Meta,
  ) {
    const loan = await this.declarableLoan(tx, user, loanId, input.locations.length > 0);
    const stamps = this.stamps(input);
    const g = await tx.guaranteeReference.create({
      data: {
        sourceSystem: 'CECAW360',
        sourceGuaranteeId: await this.declaredReference(tx, 'GA', input.recordedAtDevice),
        loanId: loan.id,
        ownerClientId: input.ownedByBorrower ? loan.clientId : null,
        guaranteeType: input.guaranteeType,
        description: input.description || null,
        addressText: input.addressText || null,
        snapshotAt: stamps.receivedAtServer,
        declaredById: user.id,
        ...stamps,
      },
    });
    const locations = [];
    for (const place of input.locations)
      locations.push(
        await this.createLocationIn(tx, user, 'GUARANTEE', g.id, loan.agencyId, place, meta),
      );
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'GUARANTEE_DECLARED',
      entityType: 'GuaranteeReference',
      entityId: g.id,
      agencyId: loan.agencyId,
      after: {
        loanId: loan.id,
        guaranteeType: g.guaranteeType,
        locations: locations.length,
        recordedAtDevice: input.recordedAtDevice,
        offlineQueued: !!input.offlineQueued,
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return {
      id: g.id,
      reference: g.sourceGuaranteeId,
      type: g.guaranteeType,
      description: g.description,
      addressText: g.addressText,
      locations,
      origin: 'FIELD_DECLARED' as const,
      declaredAt: g.recordedAtDevice!.toISOString(),
      declaredBy: `${user.firstName} ${user.lastName}`,
    };
  }

  async createGuarantor(
    tx: Tx,
    user: AuthUser,
    loanId: string,
    input: GuarantorCreateParsed,
    meta: Meta,
  ) {
    const loan = await this.declarableLoan(tx, user, loanId, input.locations.length > 0);
    const stamps = this.stamps(input);
    const g = await tx.guarantorReference.create({
      data: {
        sourceSystem: 'CECAW360',
        sourceGuarantorId: await this.declaredReference(tx, 'CA', input.recordedAtDevice),
        loanId: loan.id,
        name: input.name,
        phone: input.phone || null,
        description: input.description || null,
        declaredById: user.id,
        ...stamps,
      },
    });
    const locations = [];
    for (const place of input.locations)
      locations.push(
        await this.createLocationIn(tx, user, 'GUARANTOR', g.id, loan.agencyId, place, meta),
      );
    // Aucune donnée personnelle de la caution dans le journal : identifiants et compteurs seuls.
    await this.audit.appendWithin(tx, {
      actorId: user.id,
      action: 'GUARANTOR_DECLARED',
      entityType: 'GuarantorReference',
      entityId: g.id,
      agencyId: loan.agencyId,
      after: {
        loanId: loan.id,
        locations: locations.length,
        recordedAtDevice: input.recordedAtDevice,
        offlineQueued: !!input.offlineQueued,
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return {
      id: g.id,
      reference: g.sourceGuarantorId,
      name: g.name,
      phone: g.phone,
      description: g.description,
      locations,
      origin: 'FIELD_DECLARED' as const,
      declaredAt: g.recordedAtDevice!.toISOString(),
      declaredBy: `${user.firstName} ${user.lastName}`,
    };
  }

  async updateLocation(
    user: AuthUser,
    id: string,
    input: {
      gps?: { latitude: number; longitude: number; accuracyMeters: number };
      verificationStatus?: 'VISITED' | 'VERIFIED' | 'DISPUTED' | 'OBSOLETE';
      reason: string;
    },
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const loc = await tx.location.findUnique({ where: { id } });
      if (!loc) throw notFound('Lieu introuvable ou hors de votre périmètre.');
      const { scope } = await this.ownerFor(tx, user, loc.ownerType, loc.ownerId, 'update');
      if (input.verificationStatus === 'VERIFIED' && scope !== 'AGENCY') {
        throw forbidden('La vérification d’un lieu relève de l’encadrement de l’agence.');
      }
      const status = input.verificationStatus ?? loc.verificationStatus;
      const updated = await tx.location.update({
        where: { id },
        data: {
          ...(input.gps
            ? {
                latitude: input.gps.latitude,
                longitude: input.gps.longitude,
                accuracyMeters: input.gps.accuracyMeters,
              }
            : {}),
          verificationStatus: status,
          ...(status === 'VERIFIED' ? { verifiedAt: new Date(), verifiedById: user.id } : {}),
        },
        select: locationSelect,
      });
      await tx.locationHistory.create({
        data: {
          locationId: id,
          previousLatitude: loc.latitude,
          previousLongitude: loc.longitude,
          newLatitude: updated.latitude,
          newLongitude: updated.longitude,
          accuracyMeters: input.gps?.accuracyMeters ?? null,
          previousStatus: loc.verificationStatus,
          newStatus: status,
          reason: input.reason,
          changedById: user.id,
        },
      });
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'LOCATION_UPDATED',
        entityType: 'Location',
        entityId: id,
        agencyId: loc.agencyId,
        before: {
          latitude: loc.latitude,
          longitude: loc.longitude,
          status: loc.verificationStatus,
        },
        after: { latitude: updated.latitude, longitude: updated.longitude, status },
        reason: input.reason,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return updated;
    });
  }

  async listLocations(
    user: AuthUser,
    q: {
      page: number;
      pageSize: number;
      agencyId?: string[];
      verificationStatus?: string;
      ownerType?: string;
      ownerId?: string;
      withCoordinates?: boolean;
      q?: string;
    },
  ) {
    const scope = grantedScope(user.permissions, 'location', 'read');
    if (!scope) throw forbidden();
    let agencies = accessibleAgencyIds(user, scope);
    if (q.agencyId) agencies = agencies.filter((a) => q.agencyId!.includes(a));
    const where: Prisma.LocationWhereInput = {
      agencyId: { in: agencies },
      active: true,
      ...(q.verificationStatus
        ? {
            verificationStatus:
              q.verificationStatus as Prisma.EnumLocationVerificationStatusFilter['equals'],
          }
        : {}),
      ...(q.ownerType
        ? { ownerType: q.ownerType as Prisma.EnumLocationOwnerTypeFilter['equals'] }
        : {}),
      ...(q.ownerId ? { ownerId: q.ownerId } : {}),
      ...(q.withCoordinates ? { latitude: { not: null }, longitude: { not: null } } : {}),
      ...(q.q
        ? {
            OR: [
              { addressText: { contains: q.q, mode: 'insensitive' as const } },
              { neighborhood: { contains: q.q, mode: 'insensitive' as const } },
              { city: { contains: q.q, mode: 'insensitive' as const } },
              { description: { contains: q.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    if (scope === 'OWN') {
      const [clients, prospects] = await Promise.all([
        this.prisma.clientReference.findMany({
          where: { assignedAgentId: user.id },
          select: { id: true },
        }),
        this.prisma.prospect.findMany({
          where: { OR: [{ assignedAgentId: user.id }, { createdById: user.id }] },
          select: { id: true },
        }),
      ]);
      where.ownerId = {
        in: [...clients, ...prospects].map((o) => o.id),
        ...(q.ownerId ? { equals: q.ownerId } : {}),
      };
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.location.findMany({
        where,
        select: locationSelect,
        orderBy: { updatedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.location.count({ where }),
    ]);
    // Libellé du propriétaire (client ou prospect) pour l'affichage.
    const owners = new Map<string, string>();
    for (const c of await this.prisma.clientReference.findMany({
      where: { id: { in: items.map((i) => i.ownerId) } },
      select: { id: true, displayName: true },
    })) {
      owners.set(c.id, c.displayName);
    }
    for (const p of await this.prisma.prospect.findMany({
      where: { id: { in: items.map((i) => i.ownerId) } },
      select: { id: true, firstName: true, lastName: true, businessName: true },
    })) {
      owners.set(p.id, p.businessName ?? `${p.lastName} ${p.firstName}`);
    }
    return {
      items: items.map((l) => ({
        ...l,
        ownerLabel: owners.get(l.ownerId) ?? '—',
        verifiedAt: l.verifiedAt?.toISOString() ?? null,
        updatedAt: l.updatedAt.toISOString(),
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async history(user: AuthUser, id: string) {
    const loc = await this.prisma.location.findUnique({ where: { id } });
    if (!loc) throw notFound('Lieu introuvable ou hors de votre périmètre.');
    await this.ownerFor(this.prisma, user, loc.ownerType, loc.ownerId, 'read');
    const rows = await this.prisma.locationHistory.findMany({
      where: { locationId: id },
      orderBy: { changedAt: 'asc' },
    });
    const users = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: rows.map((r) => r.changedById) } },
          select: { id: true, firstName: true, lastName: true },
        })
      ).map((u) => [u.id, `${u.firstName} ${u.lastName}`]),
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        previousLatitude: r.previousLatitude,
        previousLongitude: r.previousLongitude,
        newLatitude: r.newLatitude,
        newLongitude: r.newLongitude,
        accuracyMeters: r.accuracyMeters,
        previousStatus: r.previousStatus,
        newStatus: r.newStatus,
        reason: r.reason,
        changedBy: users.get(r.changedById) ?? '—',
        changedAt: r.changedAt.toISOString(),
      })),
    };
  }
}

export const locationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
  agencyId: z
    .union([z.uuid(), z.array(z.uuid())])
    .optional()
    .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v])),
  verificationStatus: z
    .enum(['DECLARED', 'VISITED', 'VERIFIED', 'DISPUTED', 'OBSOLETE'])
    .optional(),
  ownerType: z.enum(['CLIENT', 'PROSPECT']).optional(),
  ownerId: z.uuid().optional(),
  withCoordinates: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  /** Recherche par adresse, quartier, ville ou description. */
  q: z.string().trim().max(100).optional(),
});
