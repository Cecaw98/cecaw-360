// Recouvrement (§4.21–4.23, F-018, F-019, F-020, D-002, D-006, D-019, D-026).
// - Couverture calculée depuis la base, en DISTINCT, sur un seul snapshot (le plus récent par
//   défaut), filtrée par le périmètre d'agence comme les listes (règle 1).
// - Une promesse n'est jamais un paiement : statut déduit des dates tant qu'un tiers n'a pas
//   enregistré de vérification (source obligatoire, montant, date, audit).
// - Aucune écriture vers les systèmes bancaires ; les références sont des imports (lecture).
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  type Coverage,
  type CoverageQuery,
  type CoverageResponse,
  type DebtorCoverageStatus,
  type DebtorListQuery,
  type DebtorRow,
  type FormPayload,
  type PromiseCreateInput,
  type PromiseListQuery,
  type PromiseStatus,
  type PromiseVerifyInput,
  type PromiseView,
  checkPromiseVerification,
  compareDecimal,
  computeCoverage,
  coveragePeriod,
  doualaDayKey,
  grantedScope,
  promiseStatus,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { thresholdValue } from '../../lib/thresholds.js';
import { accessibleAgencyIds, restrictAgencyFilter } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';
import { canOnMission } from '../missions/missions.policy.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;
export interface Meta {
  requestId: string;
  ipAddress: string | null;
}

const SOURCE_LABEL =
  'Snapshot d’impayés importé (systèmes bancaires, lecture seule) et rapports de recouvrement soumis';
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const money = (d: Prisma.Decimal) => d.toFixed(2);

interface Population {
  snapshotDate: string | null;
  /** clientId -> agence et crédits en impayé du snapshot */
  debtors: Map<
    string,
    {
      agencyId: string;
      loans: {
        id: string;
        sourceLoanId: string;
        overdue: Prisma.Decimal;
        dpd: number;
        classification: string;
      }[];
    }
  >;
}

export class RecoveryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  // ----------------------------------------------------------------- périmètre

  private debtorAgencies(user: AuthUser, agencyId?: string): string[] {
    const scope = grantedScope(user.permissions, 'debtor', 'read');
    if (!scope) throw forbidden();
    return restrictAgencyFilter(
      accessibleAgencyIds(user, scope),
      agencyId ? [agencyId] : undefined,
    );
  }

  private async population(
    db: Db,
    agencies: string[],
    snapshotDate?: string,
    notAfter?: Date,
  ): Promise<Population> {
    // Snapshot retenu : celui demandé, sinon le plus récent (au plus tard à la fin de la période
    // pour les KPI) ; jamais de mélange de dates (D-019).
    const date =
      snapshotDate ??
      (
        await db.debtorSnapshot.aggregate({
          _max: { snapshotDate: true },
          ...(notAfter ? { where: { snapshotDate: { lte: notAfter } } } : {}),
        })
      )._max.snapshotDate
        ?.toISOString()
        .slice(0, 10) ??
      null;
    const debtors: Population['debtors'] = new Map();
    if (!date) return { snapshotDate: null, debtors };
    const rows = await db.debtorSnapshot.findMany({
      where: { snapshotDate: new Date(`${date}T00:00:00Z`), agencyId: { in: agencies } },
      include: { loan: { select: { sourceLoanId: true } } },
      orderBy: [{ clientId: 'asc' }, { daysPastDue: 'desc' }],
    });
    for (const r of rows) {
      const d = debtors.get(r.clientId) ?? { agencyId: r.agencyId, loans: [] };
      d.loans.push({
        id: r.loanId,
        sourceLoanId: r.loan.sourceLoanId,
        overdue: r.overdueAmount,
        dpd: r.daysPastDue,
        classification: r.classification,
      });
      debtors.set(r.clientId, d);
    }
    return { snapshotDate: date, debtors };
  }

  private async period(q: CoverageQuery) {
    const days =
      q.periodDays ?? (await thresholdValue(this.prisma, 'DEFAULT_ANALYSIS_PERIOD_DAYS'));
    const p = coveragePeriod(q.referenceDate ?? doualaDayKey(new Date()), days);
    return { ...p, days };
  }

  /**
   * Interventions de recouvrement de la période : rapports SOUMIS des missions de domaine
   * RECOVERY (une contre-visite n'en est pas une) ; une action de suivi seule ne compte pas.
   */
  private async interventions(db: Db, clientIds: string[], from: string, to: string) {
    if (clientIds.length === 0) return [];
    return db.report.findMany({
      where: {
        status: 'SUBMITTED',
        submittedAtServer: { gte: new Date(from), lt: new Date(to) },
        mission: {
          targetType: 'CLIENT',
          targetId: { in: clientIds },
          missionType: { domain: 'RECOVERY' },
        },
      },
      select: {
        submittedAtServer: true,
        authorId: true,
        mission: { select: { targetId: true } },
        visit: { select: { contactEffective: true, checkInAtDevice: true } },
      },
    });
  }

  private sets(reports: Awaited<ReturnType<RecoveryService['interventions']>>) {
    const attempted = new Set<string>();
    const contacted = new Set<string>();
    for (const r of reports) {
      attempted.add(r.mission.targetId);
      if (r.visit?.contactEffective) contacted.add(r.mission.targetId);
    }
    return { attempted, contacted };
  }

  // ----------------------------------------------------------------- couverture (F-020)

  async coverage(user: AuthUser, q: CoverageQuery): Promise<CoverageResponse> {
    const agencies = this.debtorAgencies(user, q.agencyId);
    const pop = await this.population(this.prisma, agencies, q.snapshotDate);
    const period = await this.period(q);
    const { attempted, contacted } = this.sets(
      await this.interventions(this.prisma, [...pop.debtors.keys()], period.from, period.to),
    );
    const total = computeCoverage({
      // Aucun débiteur du périmètre dans le snapshot : source absente (règle 8).
      population: pop.snapshotDate && pop.debtors.size > 0 ? new Set(pop.debtors.keys()) : null,
      attempted,
      contacted,
    });
    const agencyRows = await this.prisma.agency.findMany({
      where: { id: { in: agencies } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    const byAgency = agencyRows.map((a) => {
      const ids = [...pop.debtors].filter(([, d]) => d.agencyId === a.id).map(([id]) => id);
      // Agence sans débiteur dans le snapshot : source absente pour elle (règle 8).
      const c: Coverage = computeCoverage({
        population: pop.snapshotDate && ids.length > 0 ? new Set(ids) : null,
        attempted,
        contacted,
      });
      return { ...c, agency: a };
    });
    const available = await this.prisma.debtorSnapshot.findMany({
      where: { agencyId: { in: agencies } },
      distinct: ['snapshotDate'],
      select: { snapshotDate: true },
      orderBy: { snapshotDate: 'desc' },
    });
    return {
      ...total,
      snapshotDate: pop.snapshotDate,
      availableSnapshots: available.map((s) => dayOf(s.snapshotDate)),
      period,
      byAgency,
      computedAt: new Date().toISOString(),
      source: SOURCE_LABEL,
    };
  }

  /**
   * Couverture sur un périmètre déjà autorisé (agences) et une période imposée : réutilisée par
   * les KPI K06 à K08 pour que les tableaux de bord et l'écran Recouvrement concordent.
   */
  async coverageFor(
    agencies: string[],
    p: { from: string; to: string; snapshotDate?: string },
  ): Promise<{ snapshotDate: string | null; coverage: Coverage }> {
    const pop = await this.population(this.prisma, agencies, p.snapshotDate, new Date(p.to));
    const { attempted, contacted } = this.sets(
      await this.interventions(this.prisma, [...pop.debtors.keys()], p.from, p.to),
    );
    return {
      snapshotDate: pop.snapshotDate,
      coverage: computeCoverage({
        // Aucun débiteur du périmètre dans le snapshot : source absente (règle 8).
        population: pop.snapshotDate && pop.debtors.size > 0 ? new Set(pop.debtors.keys()) : null,
        attempted,
        contacted,
      }),
    };
  }

  /**
   * Tableau de bord Recouvrement (§4.31) : répartition par agent et tendance hebdomadaire des
   * interventions chez les débiteurs du snapshot. Un débiteur visité par deux agents compte
   * pour chacun d'eux : les lignes par agent ne s'additionnent donc pas (signalé à l'écran).
   */
  async breakdown(agencies: string[], p: { from: string; to: string; snapshotDate?: string }) {
    const pop = await this.population(this.prisma, agencies, p.snapshotDate, new Date(p.to));
    const reports = await this.interventions(this.prisma, [...pop.debtors.keys()], p.from, p.to);
    const byAgent = new Map<
      string,
      { interventions: number; debtors: Set<string>; contacted: Set<string> }
    >();
    const weeks = new Map<
      string,
      { interventions: number; debtors: Set<string>; contacted: Set<string> }
    >();
    const start = Date.parse(p.from);
    for (const r of reports) {
      const a = byAgent.get(r.authorId) ?? {
        interventions: 0,
        debtors: new Set<string>(),
        contacted: new Set<string>(),
      };
      a.interventions += 1;
      a.debtors.add(r.mission.targetId);
      if (r.visit?.contactEffective) a.contacted.add(r.mission.targetId);
      byAgent.set(r.authorId, a);
      const week = Math.floor((r.submittedAtServer!.getTime() - start) / (7 * 86_400_000));
      const key = new Date(start + week * 7 * 86_400_000).toISOString();
      const w = weeks.get(key) ?? {
        interventions: 0,
        debtors: new Set<string>(),
        contacted: new Set<string>(),
      };
      w.interventions += 1;
      w.debtors.add(r.mission.targetId);
      if (r.visit?.contactEffective) w.contacted.add(r.mission.targetId);
      weeks.set(key, w);
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...byAgent.keys()] } },
      select: { id: true, firstName: true, lastName: true, employeeCode: true },
    });
    const names = new Map(users.map((u) => [u.id, u]));
    const weekKeys: string[] = [];
    for (let t = start; t < Date.parse(p.to); t += 7 * 86_400_000)
      weekKeys.push(new Date(t).toISOString());
    return {
      snapshotDate: pop.snapshotDate,
      byAgent: [...byAgent]
        .map(([id, a]) => ({
          agent: {
            id,
            name: names.get(id) ? `${names.get(id)!.firstName} ${names.get(id)!.lastName}` : '—',
            employeeCode: names.get(id)?.employeeCode ?? '—',
          },
          interventions: a.interventions,
          debtorsWithAction: a.debtors.size,
          debtorsContacted: a.contacted.size,
        }))
        .sort((x, y) => y.debtorsWithAction - x.debtorsWithAction),
      trend: weekKeys.map((k) => {
        const w = weeks.get(k);
        return {
          weekStart: k,
          interventions: w?.interventions ?? 0,
          debtorsVisited: w?.debtors.size ?? 0,
          debtorsContacted: w?.contacted.size ?? 0,
        };
      }),
    };
  }

  // ----------------------------------------------------------------- débiteurs (§4.21)

  async debtors(user: AuthUser, q: DebtorListQuery) {
    const agencies = this.debtorAgencies(user, q.agencyId);
    const pop = await this.population(this.prisma, agencies, q.snapshotDate);
    const period = await this.period(q);
    const ids = [...pop.debtors.keys()];
    const now = new Date();
    const [reports, lastContacts, clients, actions, promises, nextMissions, agencyRows] =
      await Promise.all([
        this.interventions(this.prisma, ids, period.from, period.to),
        this.prisma.report.findMany({
          where: {
            status: 'SUBMITTED',
            visit: { contactEffective: true },
            mission: {
              targetType: 'CLIENT',
              targetId: { in: ids },
              missionType: { domain: 'RECOVERY' },
            },
          },
          select: { submittedAtServer: true, mission: { select: { targetId: true } } },
        }),
        this.prisma.clientReference.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            displayName: true,
            sourceClientId: true,
            sourceSystem: true,
            assignedAgentId: true,
          },
        }),
        this.prisma.followUpAction.groupBy({
          by: ['clientId'],
          where: { clientId: { in: ids }, status: { in: ['OPEN', 'IN_PROGRESS'] } },
          _count: true,
        }),
        this.prisma.paymentPromise.findMany({
          where: { debtorClientId: { in: ids } },
          select: {
            debtorClientId: true,
            promisedDate: true,
            verificationOutcome: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.mission.findMany({
          where: {
            targetType: 'CLIENT',
            targetId: { in: ids },
            scheduledStartAt: { gte: now },
            status: { in: ['PLANNED', 'ASSIGNED', 'ACCEPTED', 'DECLARED'] },
          },
          select: { targetId: true, scheduledStartAt: true },
          orderBy: { scheduledStartAt: 'asc' },
        }),
        this.prisma.agency.findMany({ select: { id: true, name: true } }),
      ]);
    const agentNames = new Map(
      (
        await this.prisma.user.findMany({
          where: {
            id: { in: clients.flatMap((c) => (c.assignedAgentId ? [c.assignedAgentId] : [])) },
          },
          select: { id: true, firstName: true, lastName: true },
        })
      ).map((u) => [u.id, `${u.firstName} ${u.lastName}`]),
    );
    const dueSoon = await thresholdValue(this.prisma, 'PROMISE_DUE_SOON_DAYS');
    const today = doualaDayKey(now);
    const agencyName = new Map(agencyRows.map((a) => [a.id, a.name]));
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const perClient = new Map<string, { count: number; last: Date | null; contact: boolean }>();
    for (const r of reports) {
      const e = perClient.get(r.mission.targetId) ?? { count: 0, last: null, contact: false };
      e.count += 1;
      if (!e.last || (r.submittedAtServer && r.submittedAtServer > e.last))
        e.last = r.submittedAtServer;
      if (r.visit?.contactEffective) e.contact = true;
      perClient.set(r.mission.targetId, e);
    }
    const lastContact = new Map<string, Date>();
    for (const r of lastContacts) {
      const prev = lastContact.get(r.mission.targetId);
      if (r.submittedAtServer && (!prev || r.submittedAtServer > prev))
        lastContact.set(r.mission.targetId, r.submittedAtServer);
    }
    const openActions = new Map(actions.map((a) => [a.clientId!, a._count]));
    const promisesBy = new Map<string, typeof promises>();
    for (const p of promises)
      promisesBy.set(p.debtorClientId, [...(promisesBy.get(p.debtorClientId) ?? []), p]);
    const nextBy = new Map<string, Date>();
    for (const m of nextMissions)
      if (!nextBy.has(m.targetId) && m.scheduledStartAt) nextBy.set(m.targetId, m.scheduledStartAt);

    let rows: DebtorRow[] = ids.map((id) => {
      const d = pop.debtors.get(id)!;
      const c = clientById.get(id);
      const i = perClient.get(id);
      const coverage: DebtorCoverageStatus = i?.contact
        ? 'CONTACTED'
        : i
          ? 'ATTEMPT_ONLY'
          : 'WITHOUT_ACTION';
      const ps = promisesBy.get(id) ?? [];
      const latest = ps.at(-1);
      const total = d.loans.reduce((s, l) => s.add(l.overdue), d.loans[0]!.overdue.mul(0));
      return {
        clientId: id,
        displayName: c?.displayName ?? '—',
        sourceClientId: c?.sourceClientId ?? '—',
        sourceSystem: c?.sourceSystem ?? '—',
        agency: { id: d.agencyId, name: agencyName.get(d.agencyId) ?? '—' },
        loans: d.loans.map((l) => ({
          id: l.id,
          sourceLoanId: l.sourceLoanId,
          overdueAmount: money(l.overdue),
          daysPastDue: l.dpd,
          classification: l.classification,
        })),
        overdueAmount: money(total),
        maxDaysPastDue: Math.max(...d.loans.map((l) => l.dpd)),
        responsibleAgent: c?.assignedAgentId ? (agentNames.get(c.assignedAgentId) ?? null) : null,
        coverage,
        interventions: i?.count ?? 0,
        lastIntervention: i?.last?.toISOString() ?? null,
        lastEffectiveContact: lastContact.get(id)?.toISOString() ?? null,
        openActions: openActions.get(id) ?? 0,
        promises: {
          count: ps.length,
          latestStatus: latest
            ? promiseStatus(
                {
                  promisedDate: dayOf(latest.promisedDate),
                  verificationOutcome: latest.verificationOutcome,
                },
                today,
                dueSoon,
              )
            : null,
        },
        nextIntervention: nextBy.get(id)?.toISOString() ?? null,
      };
    });
    if (q.coverage === 'WITH_ACTION') rows = rows.filter((r) => r.coverage !== 'WITHOUT_ACTION');
    else if (q.coverage) rows = rows.filter((r) => r.coverage === q.coverage);
    if (q.q) {
      const needle = q.q.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.displayName.toLowerCase().includes(needle) ||
          r.sourceClientId.toLowerCase().includes(needle),
      );
    }
    rows.sort(
      (a, b) =>
        b.maxDaysPastDue - a.maxDaysPastDue || a.displayName.localeCompare(b.displayName, 'fr'),
    );
    return {
      items: rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
      page: q.page,
      pageSize: q.pageSize,
      total: rows.length,
      snapshotDate: pop.snapshotDate,
      period,
    };
  }

  // ----------------------------------------------------------------- promesses (F-019)

  /** Crédit retenu pour une promesse : celui du débiteur le plus en retard dans le dernier snapshot. */
  private async defaultLoan(db: Db, clientId: string) {
    const last = (await db.debtorSnapshot.aggregate({ _max: { snapshotDate: true } }))._max
      .snapshotDate;
    if (!last) return null;
    const row = await db.debtorSnapshot.findFirst({
      where: { snapshotDate: last, clientId },
      orderBy: { daysPastDue: 'desc' },
      select: { loanId: true },
    });
    return row?.loanId ?? null;
  }

  private async insertPromise(
    tx: Tx,
    p: {
      clientId: string;
      loanId: string | null;
      agencyId: string;
      missionId: string;
      recordedById: string;
      amount: string;
      promisedDate: string;
      meta: Meta;
      fromReport: boolean;
    },
  ) {
    const n = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('promise_reference_seq') AS n`;
    const reference = `PRO-${doualaDayKey(new Date()).slice(0, 4)}-${String(n[0]!.n).padStart(6, '0')}`;
    const promise = await tx.paymentPromise.create({
      data: {
        reference,
        debtorClientId: p.clientId,
        loanId: p.loanId,
        agencyId: p.agencyId,
        sourceMissionId: p.missionId,
        recordedById: p.recordedById,
        declaredAmount: p.amount,
        promisedDate: new Date(`${p.promisedDate}T00:00:00Z`),
      },
    });
    await this.audit.appendWithin(tx, {
      actorId: p.recordedById,
      action: 'PROMISE_RECORDED',
      entityType: 'PaymentPromise',
      entityId: promise.id,
      agencyId: p.agencyId,
      after: {
        reference,
        missionId: p.missionId,
        amount: p.amount,
        promisedDate: p.promisedDate,
        fromReport: p.fromReport,
      },
      requestId: p.meta.requestId,
      ipAddress: p.meta.ipAddress,
    });
    return promise;
  }

  /**
   * Promesse saisie dans le rapport de recouvrement (« Promesse de paiement recueillie »),
   * appelée DANS la transaction de soumission. Une seule par mission ; jamais un paiement.
   */
  async createFromReport(
    tx: Tx,
    input: {
      authorId: string;
      mission: { id: string; agencyId: string; targetType: string; targetId: string };
      domain: string;
      payload: FormPayload;
      meta: Meta;
    },
  ) {
    const p = input.payload;
    if (
      input.domain !== 'RECOVERY' ||
      input.mission.targetType !== 'CLIENT' ||
      p.promiseMade !== true ||
      typeof p.promiseAmount !== 'string' ||
      typeof p.promiseDate !== 'string'
    )
      return;
    if (await tx.paymentPromise.findUnique({ where: { sourceMissionId: input.mission.id } }))
      return;
    await this.insertPromise(tx, {
      clientId: input.mission.targetId,
      loanId: await this.defaultLoan(tx, input.mission.targetId),
      agencyId: input.mission.agencyId,
      missionId: input.mission.id,
      recordedById: input.authorId,
      amount: p.promiseAmount,
      promisedDate: p.promiseDate,
      meta: input.meta,
      fromReport: true,
    });
  }

  /** POST /recovery/promises : promesse recueillie lors d'une mission, hors formulaire. */
  async createPromise(tx: Tx, user: AuthUser, input: PromiseCreateInput, meta: Meta) {
    if (!grantedScope(user.permissions, 'promise', 'create')) throw forbidden();
    const m = await tx.mission.findUnique({
      where: { id: input.missionId },
      include: { missionType: { select: { domain: true } } },
    });
    if (!m || !canOnMission(user, 'read', m))
      throw notFound('Mission introuvable ou hors de votre périmètre.');
    if (m.assignedToId !== user.id)
      throw forbidden('Seul l’agent de la mission enregistre la promesse recueillie.');
    if (m.missionType.domain !== 'RECOVERY' || m.targetType !== 'CLIENT')
      throw new AppError(
        'BUSINESS_RULE',
        'Une promesse se rattache à une mission de recouvrement.',
      );
    if (!['IN_PROGRESS', 'REPORT_SUBMITTED', 'CLOSED'].includes(m.status))
      throw new AppError('BUSINESS_RULE', 'La promesse se recueille pendant ou après la visite.');
    if (input.promisedDate < doualaDayKey(new Date()))
      throw new AppError('BUSINESS_RULE', 'La date promise ne peut pas être passée.');
    if (compareDecimal(input.declaredAmount, '0') <= 0)
      throw new AppError('BUSINESS_RULE', 'Le montant promis doit être positif.');
    if (await tx.paymentPromise.findUnique({ where: { sourceMissionId: m.id } }))
      throw new AppError('CONFLICT', 'Une promesse est déjà enregistrée pour cette mission.');
    let loanId: string | null;
    if (input.loanId) {
      const loan = await tx.loanReference.findUnique({ where: { id: input.loanId } });
      if (!loan || loan.clientId !== m.targetId)
        throw new AppError(
          'BUSINESS_RULE',
          'Ce crédit n’appartient pas au débiteur de la mission.',
        );
      loanId = loan.id;
    } else loanId = await this.defaultLoan(tx, m.targetId);
    const promise = await this.insertPromise(tx, {
      clientId: m.targetId,
      loanId,
      agencyId: m.agencyId,
      missionId: m.id,
      recordedById: user.id,
      amount: input.declaredAmount,
      promisedDate: input.promisedDate,
      meta,
      fromReport: false,
    });
    return this.promise(user, promise.id, tx);
  }

  /** Vérification manuelle par un tiers (D-002) : source, montant et date obligatoires. */
  async verifyPromise(user: AuthUser, id: string, input: PromiseVerifyInput, meta: Meta) {
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.paymentPromise.findUnique({ where: { id } });
      this.assertPromiseRead(user, p);
      const promise = p!;
      const scope = grantedScope(user.permissions, 'promise', 'verify');
      if (!scope || !accessibleAgencyIds(user, scope).includes(promise.agencyId))
        throw forbidden('Votre profil ne permet pas de vérifier une promesse.');
      if (promise.recordedById === user.id)
        throw forbidden(
          'La promesse est vérifiée par un tiers, jamais par l’agent qui l’a recueillie.',
        );
      if (promise.verificationOutcome)
        throw new AppError('CONFLICT', 'Cette promesse a déjà été vérifiée.');
      const today = doualaDayKey(new Date());
      if (input.verifiedAt > today)
        throw new AppError('BUSINESS_RULE', 'La date de vérification ne peut pas être future.');
      if (input.verifiedAt < dayOf(promise.createdAt))
        throw new AppError('BUSINESS_RULE', 'La date du paiement constaté précède la promesse.');
      const incoherent = checkPromiseVerification(
        money(promise.declaredAmount),
        input.verifiedPaymentAmount,
        input.outcome,
      );
      if (incoherent) throw new AppError('BUSINESS_RULE', incoherent);
      const updated = await tx.paymentPromise.updateMany({
        where: { id, verificationOutcome: null },
        data: {
          verificationOutcome: input.outcome,
          verifiedPaymentAmount: input.verifiedPaymentAmount,
          verifiedAt: new Date(`${input.verifiedAt}T12:00:00Z`),
          verifiedById: user.id,
          verificationSource: input.verificationSource,
          verificationComment: input.comment ?? null,
        },
      });
      if (updated.count === 0)
        throw new AppError('CONFLICT', 'Cette promesse vient d’être vérifiée.');
      await this.audit.appendWithin(tx, {
        actorId: user.id,
        action: 'PROMISE_VERIFIED',
        entityType: 'PaymentPromise',
        entityId: id,
        agencyId: promise.agencyId,
        after: {
          outcome: input.outcome,
          verifiedPaymentAmount: input.verifiedPaymentAmount,
          verifiedAt: input.verifiedAt,
          source: input.verificationSource,
        },
        reason: input.comment ?? null,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
      });
      return this.promise(user, id, tx);
    });
  }

  private promiseScope(user: AuthUser): Prisma.PaymentPromiseWhereInput {
    const scope = grantedScope(user.permissions, 'promise', 'read');
    if (!scope) throw forbidden();
    const agencies = accessibleAgencyIds(user, scope);
    return scope === 'AGENCY'
      ? { agencyId: { in: agencies } }
      : { agencyId: { in: agencies }, recordedById: user.id };
  }

  private assertPromiseRead(user: AuthUser, p: { agencyId: string; recordedById: string } | null) {
    const scope = grantedScope(user.permissions, 'promise', 'read');
    const ok =
      !!p &&
      !!scope &&
      accessibleAgencyIds(user, scope).includes(p.agencyId) &&
      (scope === 'AGENCY' || p.recordedById === user.id);
    if (!ok) throw notFound('Promesse introuvable ou hors de votre périmètre.');
  }

  /** Filtre Prisma correspondant à un statut (déduit des dates pour les trois premiers). */
  private statusWhere(status: PromiseStatus, today: string, dueSoon: number) {
    const t = new Date(`${today}T00:00:00Z`);
    const limit = new Date(t.getTime() + dueSoon * 86_400_000);
    switch (status) {
      case 'RECORDED':
        return { verificationOutcome: null, promisedDate: { gt: limit } };
      case 'DUE':
        return { verificationOutcome: null, promisedDate: { gte: t, lte: limit } };
      case 'PENDING_VERIFICATION':
        return { verificationOutcome: null, promisedDate: { lt: t } };
      default:
        return { verificationOutcome: status };
    }
  }

  async promises(user: AuthUser, q: PromiseListQuery) {
    const today = doualaDayKey(new Date());
    const dueSoon = await thresholdValue(this.prisma, 'PROMISE_DUE_SOON_DAYS');
    const scopeWhere = this.promiseScope(user);
    const where: Prisma.PaymentPromiseWhereInput = {
      AND: [
        scopeWhere,
        ...(q.agencyId ? [{ agencyId: q.agencyId }] : []),
        ...(q.debtorClientId ? [{ debtorClientId: q.debtorClientId }] : []),
        ...(q.missionId ? [{ sourceMissionId: q.missionId }] : []),
        ...(q.status ? [this.statusWhere(q.status, today, dueSoon)] : []),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.paymentPromise.findMany({
        where,
        include: promiseInclude,
        orderBy: [{ promisedDate: 'asc' }, { reference: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.paymentPromise.count({ where }),
    ]);
    const names = await this.names(rows.flatMap((r) => [r.recordedById, r.verifiedById]));
    return {
      items: rows.map((r) => this.present(user, r, names, today, dueSoon)),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async promise(user: AuthUser, id: string, db: Db = this.prisma): Promise<PromiseView> {
    const p = await db.paymentPromise.findUnique({ where: { id }, include: promiseInclude });
    this.assertPromiseRead(user, p);
    const names = await this.names([p!.recordedById, p!.verifiedById], db);
    return this.present(
      user,
      p!,
      names,
      doualaDayKey(new Date()),
      await thresholdValue(this.prisma, 'PROMISE_DUE_SOON_DAYS'),
    );
  }

  /** Promesses dont l'échéance approche (alerte D-021), dans le périmètre de lecture. */
  async dueSoonCount(user: AuthUser) {
    const today = doualaDayKey(new Date());
    const dueSoon = await thresholdValue(this.prisma, 'PROMISE_DUE_SOON_DAYS');
    return this.prisma.paymentPromise.count({
      where: { AND: [this.promiseScope(user), this.statusWhere('DUE', today, dueSoon)] },
    });
  }

  private async names(ids: (string | null)[], db: Db = this.prisma) {
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(ids.filter((x): x is string => !!x))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
  }

  private present(
    user: AuthUser,
    p: PromiseRow,
    names: Map<string, string>,
    today: string,
    dueSoon: number,
  ): PromiseView {
    const verifyScope = grantedScope(user.permissions, 'promise', 'verify');
    const canVerify =
      !p.verificationOutcome &&
      p.recordedById !== user.id &&
      !!verifyScope &&
      accessibleAgencyIds(user, verifyScope).includes(p.agencyId);
    return {
      id: p.id,
      reference: p.reference,
      status: promiseStatus(
        { promisedDate: dayOf(p.promisedDate), verificationOutcome: p.verificationOutcome },
        today,
        dueSoon,
      ),
      debtor: { id: p.debtorClientId, displayName: p.debtorClient.displayName },
      agency: { id: p.agencyId, name: p.debtorClient.agency.name },
      loan: p.loan ? { id: p.loan.id, sourceLoanId: p.loan.sourceLoanId } : null,
      mission: { id: p.sourceMission.id, reference: p.sourceMission.reference },
      recordedBy: { id: p.recordedById, name: names.get(p.recordedById) ?? '—' },
      declaredAmount: money(p.declaredAmount),
      promisedDate: dayOf(p.promisedDate),
      verifiedPaymentAmount: p.verifiedPaymentAmount ? money(p.verifiedPaymentAmount) : null,
      verifiedAt: p.verifiedAt ? dayOf(p.verifiedAt) : null,
      verifiedBy: p.verifiedById
        ? { id: p.verifiedById, name: names.get(p.verifiedById) ?? '—' }
        : null,
      verificationSource: p.verificationSource,
      verificationComment: p.verificationComment,
      createdAt: p.createdAt.toISOString(),
      allowedActions: canVerify ? ['verify'] : [],
    };
  }
}

const promiseInclude = {
  debtorClient: { select: { displayName: true, agency: { select: { name: true } } } },
  loan: { select: { id: true, sourceLoanId: true } },
  sourceMission: { select: { id: true, reference: true } },
} as const;
type PromiseRow = Prisma.PaymentPromiseGetPayload<{ include: typeof promiseInclude }>;
