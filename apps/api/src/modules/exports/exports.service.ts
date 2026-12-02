import { thresholdValue } from '../../lib/thresholds.js';
// Exports contrôlés (§4.32, F-022) : planning, actions échues, résultats par agence, débiteurs.
// - Double contrôle : `export:create` ET la permission de lecture des données exportées ; les
//   lignes sont produites par les mêmes requêtes que les listes, donc filtrées par le périmètre.
// - Mentions obligatoires : institution, périmètre, date de production, période, auteur, source.
// - Journalisé (« export sensible », §5.5) sans aucune donnée personnelle dans l'audit.
import type { PrismaClient } from '@cecaw/database';
import {
  ACTION_TYPE_LABELS,
  type ActionType,
  DEBTOR_COVERAGE_LABELS,
  DEMO_BANNER_TEXT,
  EXPORT_LABELS,
  type ExportKind,
  type ExportQuery,
  INSTITUTION_NAME,
  KPI_DEFINITIONS,
  KPI_PIVOT_DIMENSION_LABELS,
  KPI_PIVOT_STATUS_LABELS,
  KPI_STATUS_LABELS,
  type KpiPivotCell,
  type KpiCode,
  type KpiResult,
  LATE_ELIGIBLE,
  MISSION_STATUS_LABELS,
  PRIORITY_LABELS,
  PROMISE_STATUS_LABELS,
  type PermissionResource,
  coveragePeriod,
  doualaDayKey,
  doualaTime,
  formatDateTimeDouala,
  grantedScope,
} from '@cecaw/shared';
import PDFDocument from 'pdfkit';
import { type ExportHeader, toCsv } from '../../lib/csv.js';
import { forbidden } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import { actionScopeWhere } from '../actions/actions.policy.js';
import type { DashboardsService } from '../dashboards/dashboards.service.js';
import type { KpiPivotService } from '../dashboards/kpi-pivot.service.js';
import type { MissionsRepository } from '../missions/missions.repository.js';
import { missionScopeWhere } from '../missions/missions.policy.js';
import type { RecoveryService } from '../recovery/recovery.service.js';

export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

export interface ExportFile {
  filename: string;
  contentType: string;
  body: Buffer;
  rows: number;
}

/** Permission de lecture exigée en plus de export:create, par type d'export. */
const READ_PERMISSION: Record<ExportKind, PermissionResource> = {
  planning: 'mission',
  'overdue-actions': 'action',
  'agency-results': 'dashboard',
  debtors: 'debtor',
  'kpi-pivot': 'dashboard',
};

const RESULT_CODES: KpiCode[] = [
  'K01',
  'K02',
  'K03',
  'K04',
  'K05',
  'K06',
  'K07',
  'K08',
  'K09',
  'K10',
];

const kpiText = (k: KpiResult | undefined) => {
  if (!k) return '';
  if (k.status !== 'OK' || k.value === null) return KPI_STATUS_LABELS[k.status];
  return k.unit === 'PERCENT' ? `${String(k.value).replace('.', ',')} %` : String(k.value);
};
const day = (d: Date | string) => formatDateTimeDouala(d).slice(0, 10);

export class ExportsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly missions: MissionsRepository,
    private readonly dashboards: Pick<DashboardsService, 'agencies'>,
    private readonly recovery: Pick<RecoveryService, 'debtors'>,
    private readonly audit: AuditService,
    private readonly demo: boolean,
    private readonly pivot: Pick<KpiPivotService, 'pivot'>,
  ) {}

  private assertAllowed(user: AuthUser, kind: ExportKind, agencyId?: string) {
    const exp = grantedScope(user.permissions, 'export', 'create');
    const read = grantedScope(user.permissions, READ_PERMISSION[kind], 'read');
    if (!exp || !read) throw forbidden('Votre profil ne permet pas cet export.');
    if (agencyId && !accessibleAgencyIds(user, exp).includes(agencyId))
      throw forbidden('Cette agence est hors de votre périmètre.');
  }

  /** Périmètre de l'export : l'agence demandée, sinon les agences lisibles pour ces données. */
  private scopeAgencies(user: AuthUser, kind: ExportKind, q: ExportQuery): string[] {
    if (q.agencyId) return [q.agencyId];
    const read = grantedScope(user.permissions, READ_PERMISSION[kind], 'read');
    return read ? accessibleAgencyIds(user, read) : [];
  }

  private async header(
    user: AuthUser,
    kind: ExportKind,
    q: ExportQuery,
    period: string,
    source: string,
  ): Promise<ExportHeader> {
    const agencyIds = this.scopeAgencies(user, kind, q);
    const agencies = await this.prisma.agency.findMany({
      where: { id: { in: agencyIds } },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    return {
      title: `${EXPORT_LABELS[kind]} — CECAW 360`,
      institution: INSTITUTION_NAME,
      scope: agencies.length ? agencies.map((a) => a.name).join(', ') : 'Aucune agence',
      producedAt: formatDateTimeDouala(new Date()),
      period,
      author: `${user.firstName} ${user.lastName} (${user.employeeCode})`,
      source,
      demoNotice: this.demo ? DEMO_BANNER_TEXT : null,
    };
  }

  private async window(q: ExportQuery) {
    const p =
      q.from && q.to
        ? { from: q.from, to: q.to }
        : coveragePeriod(
            doualaDayKey(new Date()),
            await thresholdValue(this.prisma, 'DEFAULT_ANALYSIS_PERIOD_DAYS'),
          );
    return {
      from: new Date(p.from),
      to: new Date(p.to),
      label: `du ${formatDateTimeDouala(p.from)} au ${formatDateTimeDouala(p.to)} (heure de Douala)`,
    };
  }

  async generate(
    user: AuthUser,
    kind: ExportKind,
    q: ExportQuery,
    format: 'csv' | 'pdf',
    meta: Meta,
  ): Promise<ExportFile> {
    this.assertAllowed(user, kind, q.agencyId);
    const file =
      kind === 'planning'
        ? await this.planning(user, q)
        : kind === 'overdue-actions'
          ? await this.overdueActions(user, q)
          : kind === 'agency-results'
            ? await this.agencyResults(user, q, format)
            : kind === 'kpi-pivot'
              ? await this.kpiPivot(user, q)
              : await this.debtors(user, q);
    await this.prisma.$transaction((tx) =>
      this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'EXPORT_GENERATED',
        entityType: 'Export',
        entityId: null,
        agencyId: q.agencyId ?? null,
        after: { kind, format, rows: file.rows, filters: { ...q } },
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      }),
    );
    return file;
  }

  // ------------------------------------------------------------------ planning
  private async planning(user: AuthUser, q: ExportQuery): Promise<ExportFile> {
    const scope = missionScopeWhere(user, 'read')!;
    const w = await this.window(q);
    const now = new Date();
    const rows = await this.prisma.mission.findMany({
      where: {
        AND: [
          scope,
          ...(q.agencyId ? [{ agencyId: q.agencyId }] : []),
          { scheduledStartAt: { gte: w.from, lt: w.to } },
        ],
      },
      include: {
        missionType: { select: { name: true } },
        agency: { select: { id: true, name: true } },
      },
      orderBy: [{ scheduledStartAt: 'asc' }, { reference: 'asc' }],
    });
    const labels = await this.missions.targetLabels(
      rows.map((r) => ({ type: r.targetType, id: r.targetId })),
    );
    const users = new Map(
      (
        await this.missions.usersByIds(
          rows.flatMap((r) => (r.assignedToId ? [r.assignedToId] : [])),
        )
      ).map((u) => [u.id, `${u.firstName} ${u.lastName} (${u.employeeCode})`]),
    );
    const header = await this.header(
      user,
      'planning',
      q,
      w.label,
      'Missions et affectations (CECAW 360)',
    );
    const body = toCsv(
      header,
      [
        'Référence',
        'Date',
        'Début',
        'Fin',
        'Agence',
        'Type',
        'Objet',
        'Cible',
        'Agent',
        'Statut',
        'Priorité',
        'En retard',
      ],
      rows.map((m) => [
        m.reference,
        m.scheduledStartAt ? day(m.scheduledStartAt) : '',
        m.scheduledStartAt ? doualaTime(m.scheduledStartAt) : '',
        m.scheduledEndAt ? doualaTime(m.scheduledEndAt) : '',
        m.agency.name,
        m.missionType.name,
        m.title,
        labels.get(m.targetId) ?? '',
        m.assignedToId ? (users.get(m.assignedToId) ?? '') : 'Non affectée',
        MISSION_STATUS_LABELS[m.status],
        PRIORITY_LABELS[m.priority],
        m.scheduledEndAt && LATE_ELIGIBLE.includes(m.status) && m.scheduledEndAt < now
          ? 'Oui'
          : 'Non',
      ]),
    );
    return {
      filename: `planning-${doualaDayKey(w.from)}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body,
      rows: rows.length,
    };
  }

  // ------------------------------------------------------------------ actions échues
  private async overdueActions(user: AuthUser, q: ExportQuery): Promise<ExportFile> {
    const scope = actionScopeWhere(user)!;
    const now = new Date();
    const rows = await this.prisma.followUpAction.findMany({
      where: {
        AND: [
          scope,
          ...(q.agencyId ? [{ agencyId: q.agencyId }] : []),
          { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lt: now } },
        ],
      },
      include: {
        mission: { select: { reference: true } },
        client: { select: { displayName: true } },
      },
      orderBy: [{ dueAt: 'asc' }],
    });
    const people = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: [...new Set(rows.map((r) => r.assignedToId))] } },
          select: { id: true, firstName: true, lastName: true, employeeCode: true },
        })
      ).map((u) => [u.id, `${u.firstName} ${u.lastName} (${u.employeeCode})`]),
    );
    const agencies = new Map(
      (await this.prisma.agency.findMany({ select: { id: true, name: true } })).map((a) => [
        a.id,
        a.name,
      ]),
    );
    const header = await this.header(
      user,
      'overdue-actions',
      q,
      `Situation au ${formatDateTimeDouala(now)} (actions dont l’échéance est dépassée)`,
      'Actions de suivi (CECAW 360) ; « échue » déduite de l’échéance (D-021)',
    );
    const body = toCsv(
      header,
      [
        'Référence',
        'Type',
        'Description',
        'Agence',
        'Responsable',
        'Échéance',
        'Jours de retard',
        'Priorité',
        'Escaladée',
        'Mission',
        'Client',
      ],
      rows.map((a) => [
        a.reference,
        ACTION_TYPE_LABELS[a.actionType as ActionType] ?? a.actionType,
        a.description,
        agencies.get(a.agencyId) ?? '',
        people.get(a.assignedToId) ?? '',
        formatDateTimeDouala(a.dueAt),
        Math.floor((now.getTime() - a.dueAt.getTime()) / 86_400_000),
        PRIORITY_LABELS[a.priority],
        a.escalatedAt ? 'Oui' : 'Non',
        a.mission?.reference ?? '',
        a.client?.displayName ?? '',
      ]),
    );
    return {
      filename: `actions-echues-${doualaDayKey(now)}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body,
      rows: rows.length,
    };
  }

  // ------------------------------------------------------------------ résultats par agence
  private async agencyResults(
    user: AuthUser,
    q: ExportQuery,
    format: 'csv' | 'pdf',
  ): Promise<ExportFile> {
    const w = await this.window(q);
    const data = await this.dashboards.agencies(
      user,
      {
        codes: RESULT_CODES,
        from: w.from.toISOString(),
        to: w.to.toISOString(),
        ...(q.agencyId ? { agencyId: q.agencyId } : {}),
        ...(q.snapshotDate ? { snapshotDate: q.snapshotDate } : {}),
      },
      RESULT_CODES,
    );
    const header = await this.header(
      user,
      'agency-results',
      q,
      w.label,
      'Indicateurs K01 à K10 calculés depuis la base CECAW 360 et les imports fictifs (D-027)',
    );
    const table = data.rows.map((r) => {
      const byCode = new Map(r.kpis.map((k) => [k.code, k]));
      return { agency: r.agency, cells: RESULT_CODES.map((c) => byCode.get(c)) };
    });
    const date = doualaDayKey(w.from);
    if (format === 'csv') {
      const columns = ['Agence', 'Région'];
      for (const c of RESULT_CODES)
        columns.push(`${c} ${KPI_DEFINITIONS[c].name}`, `${c} numérateur / dénominateur`);
      const body = toCsv(
        header,
        columns,
        table.map((t) => [
          t.agency.name,
          t.agency.regionName,
          ...t.cells.flatMap((k) => [
            kpiText(k),
            k ? `${k.numerator ?? ''} / ${k.denominator ?? ''}` : '',
          ]),
        ]),
      );
      return {
        filename: `resultats-agences-${date}.csv`,
        contentType: 'text/csv; charset=utf-8',
        body,
        rows: table.length,
      };
    }
    const body = await this.resultsPdf(header, table);
    return {
      filename: `resultats-agences-${date}.pdf`,
      contentType: 'application/pdf',
      body,
      rows: table.length,
    };
  }

  private resultsPdf(
    header: ExportHeader,
    table: { agency: { name: string; regionName: string }; cells: (KpiResult | undefined)[] }[],
  ): Promise<Buffer> {
    const safe = (s: string) =>
      [...s.replaceAll('→', '->')]
        .map((ch) => (ch.codePointAt(0)! <= 0xff || '’–—…'.includes(ch) ? ch : '?'))
        .join('');
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.fillColor('#102B70').fontSize(15).font('Helvetica-Bold').text(safe(header.title));
      doc.moveDown(0.3).fontSize(9).font('Helvetica').fillColor('#485467');
      for (const [k, v] of [
        ['Institution', header.institution],
        ['Périmètre', header.scope],
        ['Période concernée', header.period],
        ['Date de production', header.producedAt],
        ['Auteur de l’export', header.author],
        ['Source des chiffres', header.source],
      ] as const)
        doc.text(safe(`${k} : ${v}`));
      if (header.demoNotice)
        doc.fillColor('#B45309').font('Helvetica-Bold').text(safe(header.demoNotice));
      doc.moveDown(0.6);
      const x0 = 36;
      const first = 150;
      const col = (doc.page.width - 72 - first) / RESULT_CODES.length;
      let y = doc.y;
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#102B70');
      doc.text('Agence', x0, y, { width: first });
      RESULT_CODES.forEach((c, i) =>
        doc.text(c, x0 + first + i * col, y, { width: col, align: 'right' }),
      );
      y += 14;
      doc.font('Helvetica').fillColor('#111827');
      for (const t of table) {
        doc.text(safe(t.agency.name), x0, y, { width: first });
        t.cells.forEach((k, i) =>
          doc.text(safe(kpiText(k)), x0 + first + i * col, y, { width: col, align: 'right' }),
        );
        y += 24;
      }
      doc.moveDown(2).fontSize(7.5).fillColor('#485467');
      doc.text('', x0, y + 8);
      for (const c of RESULT_CODES)
        doc.text(safe(`${c} — ${KPI_DEFINITIONS[c].name} : ${KPI_DEFINITIONS[c].formula}`), {
          width: doc.page.width - 72,
        });
      doc.text(
        safe(
          '« NON CALCULABLE » : dénominateur nul. « DONNÉES NON DISPONIBLES » : source absente. Aucune valeur absente n’est remplacée par zéro.',
        ),
      );
      doc.end();
    });
  }

  // ------------------------------------------------------------------ tableau croisé (D-041)
  private async kpiPivot(user: AuthUser, q: ExportQuery): Promise<ExportFile> {
    const w = await this.window(q);
    const rows = q.rows ?? 'agency';
    const data = await this.pivot.pivot(user, {
      rows,
      codes: RESULT_CODES,
      from: w.from.toISOString(),
      to: w.to.toISOString(),
      ...(q.agencyId ? { agencyId: q.agencyId } : {}),
      ...(q.agentId ? { agentId: q.agentId } : {}),
      ...(q.missionTypeId ? { missionTypeId: q.missionTypeId } : {}),
      ...(q.domain ? { domain: q.domain } : {}),
      ...(q.snapshotDate ? { snapshotDate: q.snapshotDate } : {}),
    });
    const header = await this.header(
      user,
      'kpi-pivot',
      q,
      w.label,
      `Indicateurs K01 à K10 calculés depuis la base CECAW 360 par ${KPI_PIVOT_DIMENSION_LABELS[rows].toLowerCase()} ; total recalculé sur l’ensemble, jamais additionné (D-041)`,
    );
    const text = (c: KpiPivotCell | undefined, unit: 'PERCENT' | 'COUNT') => {
      if (!c) return '';
      if (c.status !== 'OK' || c.value === null) return KPI_PIVOT_STATUS_LABELS[c.status];
      return unit === 'PERCENT' ? `${String(c.value).replace('.', ',')} %` : String(c.value);
    };
    const columns = [KPI_PIVOT_DIMENSION_LABELS[rows]];
    for (const c of data.columns)
      columns.push(`${c.code} ${c.name}`, `${c.code} numérateur / dénominateur`);
    const line = (label: string, cells: Record<string, KpiPivotCell>) => [
      label,
      ...data.columns.flatMap((c) => {
        const cell = cells[c.code];
        return [
          text(cell, c.unit),
          cell && cell.status !== 'NON_VENTILABLE'
            ? `${cell.numerator ?? ''} / ${cell.denominator ?? ''}`
            : '',
        ];
      }),
    ];
    const body = toCsv(header, columns, [
      ...data.rows.map((r) => line(r.label, r.cells)),
      line('Total (recalculé)', data.total.cells),
    ]);
    return {
      filename: `tableau-croise-${rows}-${doualaDayKey(w.from)}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body,
      rows: data.rows.length,
    };
  }

  // ------------------------------------------------------------------ débiteurs
  private async debtors(user: AuthUser, q: ExportQuery): Promise<ExportFile> {
    const w = await this.window(q);
    const res = await this.recovery.debtors(user, {
      page: 1,
      pageSize: 100_000,
      ...(q.agencyId ? { agencyId: q.agencyId } : {}),
      ...(q.snapshotDate ? { snapshotDate: q.snapshotDate } : {}),
      ...(q.coverage ? { coverage: q.coverage } : {}),
      referenceDate: doualaDayKey(new Date(w.to.getTime() - 1)),
      periodDays: Math.max(1, Math.round((w.to.getTime() - w.from.getTime()) / 86_400_000)),
    });
    const header = await this.header(
      user,
      'debtors',
      q,
      `Snapshot du ${res.snapshotDate ?? 'aucun'} ; interventions ${w.label}`,
      'Snapshot d’impayés importé (lecture seule) et rapports de recouvrement (D-019)',
    );
    const body = toCsv(
      header,
      [
        'Débiteur',
        'Système source',
        'Identifiant source',
        'Agence',
        'Crédits',
        'Montant impayé (FCFA)',
        'Retard maximal (jours)',
        'Situation sur la période',
        'Interventions',
        'Dernier contact effectif',
        'Actions ouvertes',
        'Dernière promesse',
        'Prochaine intervention',
      ],
      res.items.map((d) => [
        d.displayName,
        d.sourceSystem,
        d.sourceClientId,
        d.agency.name,
        d.loans.map((l) => l.sourceLoanId).join(', '),
        d.overdueAmount.replace('.', ','),
        d.maxDaysPastDue,
        DEBTOR_COVERAGE_LABELS[d.coverage],
        d.interventions,
        d.lastEffectiveContact ? day(d.lastEffectiveContact) : '',
        d.openActions,
        d.promises.latestStatus ? PROMISE_STATUS_LABELS[d.promises.latestStatus] : '',
        d.nextIntervention ? formatDateTimeDouala(d.nextIntervention) : '',
      ]),
    );
    return {
      filename: `debiteurs-${res.snapshotDate ?? 'sans-snapshot'}${q.coverage ? `-${q.coverage.toLowerCase()}` : ''}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body,
      rows: res.items.length,
    };
  }
}
