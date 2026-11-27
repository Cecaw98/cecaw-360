// Journal d'audit (§5.5) : append-only (trigger en base) et chaîné par empreintes SHA-256.
// L'écriture est sérialisée par un verrou consultatif transactionnel pour que deux requêtes
// simultanées ne puissent pas produire deux maillons sur le même prédécesseur.
import type { Prisma, PrismaClient } from '@cecaw/database';
import { canonicalJson, sha256 } from '../../lib/hash.js';

const AUDIT_CHAIN_LOCK = 360_360_001;

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  agencyId?: string | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  reason?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  deviceId?: string | null;
}

type Tx = Prisma.TransactionClient;

function eventHash(fields: Record<string, unknown>): string {
  return sha256(canonicalJson(fields));
}

async function appendInTx(tx: Tx, entry: AuditEntry) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_CHAIN_LOCK})`;
  const last = await tx.auditEvent.findFirst({
    orderBy: { sequence: 'desc' },
    select: { eventHash: true },
  });
  const createdAt = new Date();
  const previousEventHash = last?.eventHash ?? null;
  const fields = {
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    agencyId: entry.agencyId ?? null,
    beforeJson: entry.before ?? null,
    afterJson: entry.after ?? null,
    reason: entry.reason ?? null,
    requestId: entry.requestId ?? null,
    createdAt: createdAt.toISOString(),
    previousEventHash,
  };
  return tx.auditEvent.create({
    data: {
      actorId: fields.actorId,
      action: fields.action,
      entityType: fields.entityType,
      entityId: fields.entityId,
      agencyId: fields.agencyId,
      beforeJson: entry.before ?? undefined,
      afterJson: entry.after ?? undefined,
      reason: fields.reason,
      requestId: fields.requestId,
      ipAddress: entry.ipAddress ?? null,
      deviceId: entry.deviceId ?? null,
      createdAt,
      previousEventHash,
      eventHash: eventHash(fields),
    },
  });
}

export class AuditService {
  constructor(private readonly prisma: PrismaClient) {}

  /** Ajoute un événement dans sa propre transaction. */
  append(entry: AuditEntry) {
    return this.prisma.$transaction((tx) => appendInTx(tx, entry));
  }

  /** Ajoute un événement dans une transaction métier existante (atomicité avec l'action). */
  appendWithin(tx: Tx, entry: AuditEntry) {
    return appendInTx(tx, entry);
  }

  /** Recalcule toute la chaîne ; renvoie le premier maillon incohérent, ou null. */
  async verifyChain(): Promise<{ sequence: bigint; reason: string } | null> {
    const events = await this.prisma.auditEvent.findMany({ orderBy: { sequence: 'asc' } });
    let previous: string | null = null;
    for (const e of events) {
      if (e.previousEventHash !== previous) {
        return { sequence: e.sequence, reason: 'Maillon précédent incohérent' };
      }
      const expected = eventHash({
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId,
        agencyId: e.agencyId,
        beforeJson: e.beforeJson ?? null,
        afterJson: e.afterJson ?? null,
        reason: e.reason,
        requestId: e.requestId,
        createdAt: e.createdAt.toISOString(),
        previousEventHash: e.previousEventHash,
      });
      if (expected !== e.eventHash) return { sequence: e.sequence, reason: 'Empreinte invalide' };
      previous = e.eventHash;
    }
    return null;
  }
}
