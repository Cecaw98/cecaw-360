// Alertes calculées à la lecture (§4.20, D-021) : aucune tâche planifiée, aucun statut écrit.
// Chaque compteur applique le même filtrage par périmètre que la liste correspondante (règle 1).
// Une alerte dont l'utilisateur ne lit pas la source n'est pas renvoyée.
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  ALERT_LABELS,
  type AlertCode,
  type AlertsResponse,
  LATE_ELIGIBLE,
  grantedScope,
} from '@cecaw/shared';
import { thresholdValue } from '../../lib/thresholds.js';
import type { AuthUser } from '../../types.js';
import { actionScopeWhere } from '../actions/actions.policy.js';
import { missionScopeWhere } from '../missions/missions.policy.js';
import type { RecoveryService } from '../recovery/recovery.service.js';
import { verificationAgencies } from '../verifications/verifications.policy.js';

export class AlertsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly recovery?: Pick<RecoveryService, 'dueSoonCount'>,
  ) {}

  async compute(user: AuthUser): Promise<AlertsResponse> {
    const now = new Date();
    const items: AlertsResponse['items'] = [];
    const push = (code: AlertCode, count: number | null, link: string | null) =>
      items.push({ code, label: ALERT_LABELS[code], count, link });

    const actions = actionScopeWhere(user);
    if (actions) {
      push(
        'OVERDUE_ACTIONS',
        await this.prisma.followUpAction.count({
          where: {
            AND: [actions, { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lt: now } }],
          },
        }),
        '/actions?status=OVERDUE',
      );
    }

    // Contre-visites à réaliser : celles du périmètre de lecture, et celles confiées à l'utilisateur.
    const cvAgencies = verificationAgencies(user, 'read');
    const cvWhere: Prisma.CounterVerificationWhereInput[] = [];
    if (cvAgencies.length) cvWhere.push({ originalMission: { agencyId: { in: cvAgencies } } });
    if (grantedScope(user.permissions, 'verification', 'execute'))
      cvWhere.push({ supervisorId: user.id });
    if (cvWhere.length) {
      push(
        'COUNTER_VISITS_TO_DO',
        await this.prisma.counterVerification.count({
          where: {
            status: 'DRAFT',
            verificationMission: { status: { notIn: ['CANCELLED'] } },
            OR: cvWhere,
          },
        }),
        cvAgencies.length ? '/verifications?status=DRAFT' : null,
      );
    }

    const missions = missionScopeWhere(user, 'read');
    if (missions) {
      push(
        'LATE_MISSIONS',
        await this.prisma.mission.count({
          where: {
            AND: [missions, { scheduledEndAt: { lt: now }, status: { in: [...LATE_ELIGIBLE] } }],
          },
        }),
        '/missions?late=true',
      );
      // Rapport non transmis : visite terminée depuis plus que le délai provisoire, rapport non
      // reçu par le serveur (mission toujours en cours).
      const deadline = await thresholdValue(this.prisma, 'REPORT_SUBMISSION_DEADLINE_MINUTES');
      push(
        'UNTRANSMITTED_REPORTS',
        await this.prisma.mission.count({
          where: {
            AND: [
              missions,
              {
                status: 'IN_PROGRESS',
                visits: {
                  some: { checkOutAtDevice: { lt: new Date(now.getTime() - deadline * 60_000) } },
                },
              },
            ],
          },
        }),
        '/missions?status=IN_PROGRESS',
      );
    }

    // Promesses dont la date approche (D-002 : statut DUE déduit des dates).
    if (grantedScope(user.permissions, 'promise', 'read'))
      push(
        'PROMISES_DUE_SOON',
        this.recovery ? await this.recovery.dueSoonCount(user) : null,
        '/recovery?tab=promises&status=DUE',
      );

    return { items, computedAt: now.toISOString() };
  }
}
