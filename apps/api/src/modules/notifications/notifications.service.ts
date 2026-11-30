// Notifications internes (D-021) : enregistrées pour des événements seulement, lues par leur seul
// destinataire. Ni e-mail ni SMS. Aucune donnée personnelle dans le texte (références uniquement).
import type { Prisma, PrismaClient } from '@cecaw/database';
import type { NotificationType, NotificationView } from '@cecaw/shared';
import { notFound } from '../../lib/errors.js';
import type { AuthUser } from '../../types.js';

type Tx = Prisma.TransactionClient;

const LINKS: Record<string, (id: string) => string> = {
  FollowUpAction: (id) => `/actions/${id}`,
  CounterVerification: (id) => `/verifications/${id}`,
  Mission: (id) => `/missions/${id}`,
};

export interface NotificationInput {
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityType: keyof typeof LINKS;
  relatedEntityId: string;
}

/** Enregistre une notification pour chaque destinataire distinct, l'auteur de l'événement exclu. */
export async function notify(
  tx: Tx,
  recipients: readonly (string | null | undefined)[],
  actorId: string,
  n: NotificationInput,
) {
  const ids = [...new Set(recipients.filter((r): r is string => !!r && r !== actorId))];
  if (ids.length === 0) return;
  await tx.notification.createMany({
    data: ids.map((recipientId) => ({ recipientId, ...n })),
  });
}

/** Chefs d'agence actifs ayant l'agence dans leur périmètre (destinataires des escalades). */
export async function agencyChiefs(tx: Tx, agencyId: string): Promise<string[]> {
  const now = new Date();
  const users = await tx.user.findMany({
    where: {
      active: true,
      archivedAt: null,
      roles: { some: { role: { code: 'CHEF_AGENCE' } } },
      agencyScopes: {
        some: {
          agencyId,
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
        },
      },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export class NotificationsService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(user: AuthUser, q: { page: number; pageSize: number; unread: boolean }) {
    const where: Prisma.NotificationWhereInput = {
      recipientId: user.id,
      ...(q.unread ? { readAt: null } : {}),
    };
    const [rows, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { recipientId: user.id, readAt: null } }),
    ]);
    return {
      items: rows.map((n) => this.present(n)),
      page: q.page,
      pageSize: q.pageSize,
      total,
      unread,
    };
  }

  /** Seul le destinataire peut marquer sa notification : toute autre => 404. */
  async markRead(user: AuthUser, id: string) {
    const n = await this.prisma.notification.findUnique({ where: { id } });
    if (!n || n.recipientId !== user.id) throw notFound('Notification introuvable.');
    const updated = n.readAt
      ? n
      : await this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    return this.present(updated);
  }

  async markAllRead(user: AuthUser) {
    const res = await this.prisma.notification.updateMany({
      where: { recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }

  private present(n: Prisma.NotificationGetPayload<object>): NotificationView {
    const link =
      n.relatedEntityType && n.relatedEntityId && LINKS[n.relatedEntityType]
        ? LINKS[n.relatedEntityType]!(n.relatedEntityId)
        : null;
    return {
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      relatedEntityType: n.relatedEntityType,
      relatedEntityId: n.relatedEntityId,
      link,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    };
  }
}
