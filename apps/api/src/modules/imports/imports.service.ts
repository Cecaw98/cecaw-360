// Import contrôlé des référentiels (F-024, T11, D-029).
// - Lecture seule vis-à-vis de CLOUDBANK / AUXOBANK : CECAW 360 reçoit des extractions, n'écrit
//   jamais chez eux (règle 11).
// - Un même fichier (source, entité, checksum) ne s'importe qu'une fois (contrainte en base).
// - Rejet ligne par ligne ; les lignes valides sont créées ou mises à jour sur la clé
//   (source, identifiant source) ; rien n'est jamais supprimé.
// - Chaque ligne est contrôlée dans le périmètre d'agence de l'utilisateur (règle 1).
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@cecaw/database';
import {
  IMPORT_KEY_COLUMN,
  ImportFileError,
  type ImportBatchView,
  type ImportPreview,
  type ImportRejectView,
  type ImportRequest,
  type ImportRow,
  type PermissionAction,
  checkImportRow,
  doualaDayKey,
  grantedScope,
  parseImportFile,
} from '@cecaw/shared';
import { AppError, forbidden, notFound } from '../../lib/errors.js';
import { accessibleAgencyIds } from '../../policies/agency-scope.js';
import type { AuthUser } from '../../types.js';
import type { AuditService } from '../audit/audit.service.js';

type Db = PrismaClient | Prisma.TransactionClient;

export interface ImportMeta {
  requestId: string;
  ipAddress: string | null;
}

interface RejectedRow {
  rowNumber: number;
  errorCode: string;
  errorMessage: string;
  payload: Record<string, string>;
  agencyId: string | null;
}

/** Opération retenue pour une ligne valide. */
type Operation =
  | { entity: 'CLIENT'; existingId: string | null; agencyId: string; v: Record<string, string> }
  | {
      entity: 'LOAN';
      existingId: string | null;
      agencyId: string;
      clientId: string;
      v: Record<string, string>;
    }
  | {
      entity: 'DEBTOR_SNAPSHOT';
      agencyId: string;
      clientId: string;
      loanId: string;
      v: Record<string, string>;
    }
  | {
      entity: 'GUARANTEE';
      existingId: string | null;
      agencyId: string;
      loanId: string;
      ownerClientId: string | null;
      v: Record<string, string>;
    }
  | {
      entity: 'GUARANTOR';
      existingId: string | null;
      agencyId: string;
      loanId: string;
      v: Record<string, string>;
    };

interface Analysis {
  checksum: string;
  fictitious: boolean;
  totalRows: number;
  operations: Operation[];
  rejects: RejectedRow[];
}

const REJECT = {
  INVALID_COLLECTOR: 'Le collecteur exige une source AUXOBANK, un code et un nom.',
  DUPLICATE_IN_FILE: 'Identifiant présent plusieurs fois dans le fichier (ligne ignorée).',
  UNKNOWN_AGENCY: 'Code d’agence inconnu.',
  AGENCY_OUT_OF_SCOPE: 'Agence hors de votre périmètre.',
  AGENCY_CHANGED:
    'Le client est déjà rattaché à une autre agence : changement d’agence à traiter manuellement.',
  UNKNOWN_CLIENT: 'Client inconnu pour cette source : importez d’abord le fichier des clients.',
  CLIENT_CHANGED: 'Le crédit est déjà rattaché à un autre client : à traiter manuellement.',
  UNKNOWN_LOAN: 'Crédit inconnu pour cette source : importez d’abord le fichier des crédits.',
  SNAPSHOT_ROW_EXISTS: 'Ce crédit figure déjà dans le snapshot de cette date (jamais remplacé).',
  STALE_DATA: 'Les données en base sont plus récentes que cette date d’arrêté.',
  LOAN_CHANGED:
    'Cette garantie ou caution est déjà rattachée à un autre crédit : à traiter manuellement.',
  UNKNOWN_OWNER:
    'Client propriétaire inconnu pour cette source : importez d’abord le fichier des clients.',
} as const;

const day = (d: Date) => d.toISOString().slice(0, 10);

export class ImportsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly demoMode: boolean,
  ) {}

  private agencies(user: AuthUser, action: PermissionAction): string[] {
    const scope = grantedScope(user.permissions, 'import', action);
    if (!scope) throw forbidden();
    return accessibleAgencyIds(user, scope);
  }

  // ------------------------------------------------------------------ analyse

  private async analyse(db: Db, user: AuthUser, input: ImportRequest): Promise<Analysis> {
    const scope = new Set(this.agencies(user, 'execute'));
    if (input.snapshotDate > doualaDayKey(new Date()))
      throw new AppError('BUSINESS_RULE', 'La date d’arrêté ne peut pas être dans le futur.', {
        reason: 'FUTURE_SNAPSHOT',
      });
    let file;
    try {
      file = parseImportFile(input.entityType, input.format, input.content);
    } catch (e) {
      if (e instanceof ImportFileError)
        throw new AppError('BUSINESS_RULE', e.message, { reason: e.code });
      throw e;
    }
    // Mode DEMO : seules des données déclarées fictives sont acceptées (§5.4, D-029).
    if (this.demoMode && !file.fictitious)
      throw new AppError(
        'BUSINESS_RULE',
        'Mode DÉMONSTRATION : le fichier doit se déclarer fictif (ligne « # DONNEES FICTIVES » ou « donnees_fictives »: true).',
        { reason: 'NOT_FICTITIOUS' },
      );

    const checksum = createHash('sha256').update(input.content, 'utf8').digest('hex');
    const rejects: RejectedRow[] = [];
    const valid: { row: ImportRow; v: Record<string, string> }[] = [];
    const seen = new Set<string>();
    const keyColumn = IMPORT_KEY_COLUMN[input.entityType];
    for (const row of file.rows) {
      const check = checkImportRow(input.entityType, row.values);
      if (!check.ok) {
        rejects.push(this.reject(row, check.code, check.message, null));
        continue;
      }
      const key = check.values[keyColumn]!;
      if (seen.has(key)) {
        rejects.push(this.reject(row, 'DUPLICATE_IN_FILE', REJECT.DUPLICATE_IN_FILE, null));
        continue;
      }
      seen.add(key);
      valid.push({ row, v: check.values });
    }

    const snapshot = new Date(`${input.snapshotDate}T00:00:00Z`);
    const source = input.sourceSystem;
    const operations: Operation[] = [];
    const out = (row: ImportRow, code: keyof typeof REJECT, agencyId: string | null) =>
      rejects.push(this.reject(row, code, REJECT[code], agencyId));

    if (input.entityType === 'CLIENT') {
      const agencies = new Map(
        (await db.agency.findMany({ select: { id: true, code: true } })).map((a) => [a.code, a.id]),
      );
      const existing = new Map(
        (
          await db.clientReference.findMany({
            where: {
              sourceSystem: source,
              sourceClientId: { in: valid.map((x) => x.v.identifiant_client!) },
            },
            select: { id: true, sourceClientId: true, agencyId: true, sourceSnapshotAt: true },
          })
        ).map((c) => [c.sourceClientId, c]),
      );
      for (const { row, v } of valid) {
        const agencyId = agencies.get(v.code_agence!.toUpperCase());
        const found = existing.get(v.identifiant_client!);
        if (!agencyId) out(row, 'UNKNOWN_AGENCY', null);
        else if (!scope.has(agencyId)) out(row, 'AGENCY_OUT_OF_SCOPE', agencyId);
        else if (
          (v.code_collecteur || v.nom_collecteur) &&
          (source !== 'AUXOBANK' || !v.code_collecteur || !v.nom_collecteur)
        )
          out(row, 'INVALID_COLLECTOR', agencyId);
        else if (found && found.agencyId !== agencyId) out(row, 'AGENCY_CHANGED', found.agencyId);
        else if (found?.sourceSnapshotAt && found.sourceSnapshotAt > snapshot)
          out(row, 'STALE_DATA', agencyId);
        else operations.push({ entity: 'CLIENT', existingId: found?.id ?? null, agencyId, v });
      }
    } else if (input.entityType === 'LOAN') {
      const clients = new Map(
        (
          await db.clientReference.findMany({
            where: {
              sourceSystem: source,
              sourceClientId: { in: valid.map((x) => x.v.identifiant_client!) },
            },
            select: { id: true, sourceClientId: true, agencyId: true },
          })
        ).map((c) => [c.sourceClientId, c]),
      );
      const existing = new Map(
        (
          await db.loanReference.findMany({
            where: {
              sourceSystem: source,
              sourceLoanId: { in: valid.map((x) => x.v.identifiant_credit!) },
            },
            select: { id: true, sourceLoanId: true, clientId: true, snapshotAt: true },
          })
        ).map((l) => [l.sourceLoanId, l]),
      );
      for (const { row, v } of valid) {
        const client = clients.get(v.identifiant_client!);
        const found = existing.get(v.identifiant_credit!);
        if (!client) out(row, 'UNKNOWN_CLIENT', null);
        else if (!scope.has(client.agencyId)) out(row, 'AGENCY_OUT_OF_SCOPE', client.agencyId);
        else if (found && found.clientId !== client.id) out(row, 'CLIENT_CHANGED', client.agencyId);
        else if (found && found.snapshotAt > snapshot) out(row, 'STALE_DATA', client.agencyId);
        else
          operations.push({
            entity: 'LOAN',
            existingId: found?.id ?? null,
            agencyId: client.agencyId,
            clientId: client.id,
            v,
          });
      }
    } else if (input.entityType === 'GUARANTEE' || input.entityType === 'GUARANTOR') {
      await this.analyseGuarantees(
        db,
        input.entityType,
        source,
        snapshot,
        scope,
        valid,
        operations,
        out,
      );
    } else {
      const loans = new Map(
        (
          await db.loanReference.findMany({
            where: {
              sourceSystem: source,
              sourceLoanId: { in: valid.map((x) => x.v.identifiant_credit!) },
            },
            select: { id: true, sourceLoanId: true, clientId: true, agencyId: true },
          })
        ).map((l) => [l.sourceLoanId, l]),
      );
      const already = new Set(
        (
          await db.debtorSnapshot.findMany({
            where: { snapshotDate: snapshot, loanId: { in: [...loans.values()].map((l) => l.id) } },
            select: { loanId: true },
          })
        ).map((s) => s.loanId),
      );
      for (const { row, v } of valid) {
        const loan = loans.get(v.identifiant_credit!);
        if (!loan) out(row, 'UNKNOWN_LOAN', null);
        else if (!scope.has(loan.agencyId)) out(row, 'AGENCY_OUT_OF_SCOPE', loan.agencyId);
        else if (already.has(loan.id)) out(row, 'SNAPSHOT_ROW_EXISTS', loan.agencyId);
        else
          operations.push({
            entity: 'DEBTOR_SNAPSHOT',
            agencyId: loan.agencyId,
            clientId: loan.clientId,
            loanId: loan.id,
            v,
          });
      }
    }
    rejects.sort((a, b) => a.rowNumber - b.rowNumber);
    return {
      checksum,
      fictitious: file.fictitious,
      totalRows: file.rows.length,
      operations,
      rejects,
    };
  }

  /** D-041 : garanties et cautions, rattachées à un crédit déjà importé de la même source. */
  private async analyseGuarantees(
    db: Db,
    entity: 'GUARANTEE' | 'GUARANTOR',
    source: ImportRequest['sourceSystem'],
    snapshot: Date,
    scope: Set<string>,
    valid: { row: ImportRow; v: Record<string, string> }[],
    operations: Operation[],
    out: (row: ImportRow, code: keyof typeof REJECT, agencyId: string | null) => void,
  ) {
    const loans = new Map(
      (
        await db.loanReference.findMany({
          where: {
            sourceSystem: source,
            sourceLoanId: { in: valid.map((x) => x.v.identifiant_credit!) },
          },
          select: { id: true, sourceLoanId: true, agencyId: true },
        })
      ).map((l) => [l.sourceLoanId, l]),
    );
    const ids = valid.map(
      (x) => x.v[entity === 'GUARANTEE' ? 'identifiant_garantie' : 'identifiant_caution']!,
    );
    const existing = new Map<string, { id: string; loanId: string; snapshotAt: Date | null }>(
      entity === 'GUARANTEE'
        ? (
            await db.guaranteeReference.findMany({
              where: { sourceSystem: source, sourceGuaranteeId: { in: ids } },
              select: { id: true, sourceGuaranteeId: true, loanId: true, snapshotAt: true },
            })
          ).map((g) => [g.sourceGuaranteeId, g])
        : (
            await db.guarantorReference.findMany({
              where: { sourceSystem: source, sourceGuarantorId: { in: ids } },
              select: { id: true, sourceGuarantorId: true, loanId: true, snapshotAt: true },
            })
          ).map((g) => [g.sourceGuarantorId, g]),
    );
    const owners =
      entity === 'GUARANTEE'
        ? new Map(
            (
              await db.clientReference.findMany({
                where: {
                  sourceSystem: source,
                  sourceClientId: {
                    in: valid
                      .map((x) => x.v.identifiant_client_proprietaire)
                      .filter((x): x is string => !!x),
                  },
                },
                select: { id: true, sourceClientId: true },
              })
            ).map((c) => [c.sourceClientId, c.id]),
          )
        : new Map<string, string>();
    valid.forEach(({ row, v }, i) => {
      const loan = loans.get(v.identifiant_credit!);
      const found = existing.get(ids[i]!);
      const ownerRef = v.identifiant_client_proprietaire;
      if (!loan) out(row, 'UNKNOWN_LOAN', null);
      else if (!scope.has(loan.agencyId)) out(row, 'AGENCY_OUT_OF_SCOPE', loan.agencyId);
      else if (found && found.loanId !== loan.id) out(row, 'LOAN_CHANGED', loan.agencyId);
      else if (found?.snapshotAt && found.snapshotAt > snapshot)
        out(row, 'STALE_DATA', loan.agencyId);
      else if (entity === 'GUARANTEE' && ownerRef && !owners.has(ownerRef))
        out(row, 'UNKNOWN_OWNER', loan.agencyId);
      else if (entity === 'GUARANTEE')
        operations.push({
          entity,
          existingId: found?.id ?? null,
          agencyId: loan.agencyId,
          loanId: loan.id,
          ownerClientId: ownerRef ? owners.get(ownerRef)! : null,
          v,
        });
      else
        operations.push({
          entity,
          existingId: found?.id ?? null,
          agencyId: loan.agencyId,
          loanId: loan.id,
          v,
        });
    });
  }

  private reject(
    row: ImportRow,
    errorCode: string,
    errorMessage: string,
    agencyId: string | null,
  ): RejectedRow {
    return { rowNumber: row.rowNumber, errorCode, errorMessage, payload: row.values, agencyId };
  }

  private findBatch(db: Db, input: ImportRequest, checksum: string) {
    return db.importBatch.findUnique({
      where: {
        sourceSystem_entityType_checksum: {
          sourceSystem: input.sourceSystem,
          entityType: input.entityType,
          checksum,
        },
      },
      select: { id: true, finishedAt: true },
    });
  }

  // ------------------------------------------------------------------ aperçu

  /** Aperçu sans aucune écriture : ce que l'exécution créerait, mettrait à jour ou rejetterait. */
  async preview(user: AuthUser, input: ImportRequest): Promise<ImportPreview> {
    const a = await this.analyse(this.prisma, user, input);
    const done = await this.findBatch(this.prisma, input, a.checksum);
    const created = a.operations.filter(
      (o) => o.entity === 'DEBTOR_SNAPSHOT' || !o.existingId,
    ).length;
    return {
      checksum: a.checksum,
      fictitious: a.fictitious,
      totalRows: a.totalRows,
      validRows: a.operations.length,
      created,
      updated: a.operations.length - created,
      rejectedRows: a.rejects.length,
      rejects: a.rejects
        .slice(0, 100)
        .map(({ rowNumber, errorCode, errorMessage }) => ({ rowNumber, errorCode, errorMessage })),
      alreadyImported: done
        ? { id: done.id, finishedAt: done.finishedAt?.toISOString() ?? null }
        : null,
    };
  }

  // ------------------------------------------------------------------ exécution

  async execute(user: AuthUser, input: ImportRequest, meta: ImportMeta): Promise<ImportBatchView> {
    try {
      const id = await this.prisma.$transaction(
        async (tx) => {
          const a = await this.analyse(tx, user, input);
          const done = await this.findBatch(tx, input, a.checksum);
          if (done) throw this.alreadyImported(done.id);
          const snapshot = new Date(`${input.snapshotDate}T00:00:00Z`);
          const batch = await tx.importBatch.create({
            data: {
              sourceSystem: input.sourceSystem,
              entityType: input.entityType,
              filename: input.filename,
              checksum: a.checksum,
              snapshotDate: snapshot,
              status: 'RUNNING',
              createdById: user.id,
            },
          });
          await this.apply(tx, input, snapshot, batch.id, a.operations);
          if (a.rejects.length)
            await tx.importReject.createMany({
              data: a.rejects.map((r) => ({
                importBatchId: batch.id,
                rowNumber: r.rowNumber,
                errorCode: r.errorCode,
                errorMessage: r.errorMessage,
                payloadJson: r.payload,
                agencyId: r.agencyId,
              })),
            });
          await tx.importBatch.update({
            where: { id: batch.id },
            data: {
              status: 'COMPLETED',
              finishedAt: new Date(),
              importedCount: a.operations.length,
              rejectedCount: a.rejects.length,
            },
          });
          // Audit : comptes seulement, aucune donnée des lignes (règle 12).
          await this.audit.appendWithin(tx, {
            actorId: user.id,
            action: 'IMPORT_EXECUTED',
            entityType: 'ImportBatch',
            entityId: batch.id,
            after: {
              sourceSystem: input.sourceSystem,
              entityType: input.entityType,
              snapshotDate: input.snapshotDate,
              checksum: a.checksum,
              imported: a.operations.length,
              rejected: a.rejects.length,
            },
            requestId: meta.requestId,
            ipAddress: meta.ipAddress,
          });
          return batch.id;
        },
        { timeout: 120_000, maxWait: 10_000 },
      );
      return this.get(user, id);
    } catch (e) {
      // Deux exécutions simultanées du même fichier : la contrainte unique tranche.
      if ((e as { code?: string }).code === 'P2002') {
        const a = createHash('sha256').update(input.content, 'utf8').digest('hex');
        const done = await this.findBatch(this.prisma, input, a);
        throw this.alreadyImported(done?.id ?? null);
      }
      throw e;
    }
  }

  private alreadyImported(id: string | null) {
    return new AppError(
      'CONFLICT',
      'Ce fichier a déjà été importé : aucune ligne n’a été reprise.',
      {
        reason: 'ALREADY_IMPORTED',
        importId: id,
      },
    );
  }

  private async apply(
    tx: Prisma.TransactionClient,
    input: ImportRequest,
    snapshot: Date,
    importBatchId: string,
    operations: Operation[],
  ) {
    const source = input.sourceSystem;
    for (const op of operations) {
      if (op.entity === 'CLIENT') {
        const data = {
          displayName: op.v.nom!,
          ...(op.v.code_collecteur
            ? { collectorCode: op.v.code_collecteur, collectorName: op.v.nom_collecteur! }
            : {}),
          clientType: op.v.type_client!,
          phone: op.v.telephone ?? null,
          status: op.v.statut!,
          sourceSnapshotAt: snapshot,
          importBatchId,
        };
        if (op.existingId) await tx.clientReference.update({ where: { id: op.existingId }, data });
        else
          await tx.clientReference.create({
            data: {
              ...data,
              sourceSystem: source,
              sourceClientId: op.v.identifiant_client!,
              agencyId: op.agencyId,
            },
          });
      } else if (op.entity === 'GUARANTEE') {
        const data = {
          guaranteeType: op.v.type_garantie!,
          description: op.v.description ?? null,
          addressText: op.v.adresse ?? null,
          ownerClientId: op.ownerClientId,
          snapshotAt: snapshot,
          importBatchId,
        };
        if (op.existingId)
          await tx.guaranteeReference.update({ where: { id: op.existingId }, data });
        else
          await tx.guaranteeReference.create({
            data: {
              ...data,
              sourceSystem: source,
              sourceGuaranteeId: op.v.identifiant_garantie!,
              loanId: op.loanId,
            },
          });
      } else if (op.entity === 'GUARANTOR') {
        const data = {
          name: op.v.nom!,
          phone: op.v.telephone ?? null,
          description: op.v.description ?? null,
          snapshotAt: snapshot,
          importBatchId,
        };
        if (op.existingId)
          await tx.guarantorReference.update({ where: { id: op.existingId }, data });
        else
          await tx.guarantorReference.create({
            data: {
              ...data,
              sourceSystem: source,
              sourceGuarantorId: op.v.identifiant_caution!,
              loanId: op.loanId,
            },
          });
      } else if (op.entity === 'LOAN') {
        const data = {
          outstandingBalance: op.v.encours!,
          loanStatus: op.v.statut_credit!,
          daysPastDue: Number(op.v.jours_retard),
          snapshotAt: snapshot,
          importBatchId,
        };
        if (op.existingId) await tx.loanReference.update({ where: { id: op.existingId }, data });
        else
          await tx.loanReference.create({
            data: {
              ...data,
              sourceSystem: source,
              sourceLoanId: op.v.identifiant_credit!,
              clientId: op.clientId,
              agencyId: op.agencyId,
            },
          });
      }
    }
    const snapshots = operations.filter((o) => o.entity === 'DEBTOR_SNAPSHOT');
    if (snapshots.length)
      await tx.debtorSnapshot.createMany({
        data: snapshots.map((o) => ({
          snapshotDate: snapshot,
          clientId: o.clientId,
          loanId: o.loanId,
          agencyId: o.agencyId,
          overdueAmount: o.v.montant_impaye!,
          daysPastDue: Number(o.v.jours_retard),
          classification: o.v.classification!,
          sourceSystem: source,
          importBatchId,
        })),
      });
  }

  // ------------------------------------------------------------------ lecture

  private view(
    b: {
      id: string;
      sourceSystem: string;
      entityType: string;
      filename: string;
      checksum: string;
      snapshotDate: Date;
      status: ImportBatchView['status'];
      startedAt: Date;
      finishedAt: Date | null;
      importedCount: number;
      rejectedCount: number;
      createdById: string | null;
    },
    names: Map<string, string>,
  ): ImportBatchView {
    return {
      id: b.id,
      sourceSystem: b.sourceSystem,
      entityType: b.entityType,
      filename: b.filename,
      checksum: b.checksum,
      snapshotDate: day(b.snapshotDate),
      status: b.status,
      startedAt: b.startedAt.toISOString(),
      finishedAt: b.finishedAt?.toISOString() ?? null,
      importedCount: b.importedCount,
      rejectedCount: b.rejectedCount,
      createdBy: b.createdById ? (names.get(b.createdById) ?? null) : null,
    };
  }

  private async names(ids: (string | null)[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids.filter((x): x is string => !!x) } },
      select: { id: true, firstName: true, lastName: true, employeeCode: true },
    });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName} (${u.employeeCode})`]));
  }

  /**
   * Les lots ne portent pas d'agence (un fichier peut en couvrir plusieurs) : leurs métadonnées
   * (fichier, comptes, auteur) sont visibles des profils `import:read`. Les lignes rejetées, elles,
   * sont filtrées par agence (voir rejects()).
   */
  async list(user: AuthUser, q: { page: number; pageSize: number }) {
    this.agencies(user, 'read');
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.importBatch.findMany({
        orderBy: { startedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.importBatch.count(),
    ]);
    const names = await this.names(rows.map((r) => r.createdById));
    return {
      items: rows.map((r) => this.view(r, names)),
      page: q.page,
      pageSize: q.pageSize,
      total,
    };
  }

  async get(user: AuthUser, id: string): Promise<ImportBatchView> {
    this.agencies(user, 'read');
    const b = await this.prisma.importBatch.findUnique({ where: { id } });
    if (!b) throw notFound('Import introuvable.');
    return this.view(b, await this.names([b.createdById]));
  }

  /**
   * Rejets d'un lot : ceux des agences du périmètre ; ceux dont l'agence n'a pas pu être
   * identifiée seulement pour qui peut exécuter les imports (il doit corriger le fichier).
   */
  async rejects(user: AuthUser, id: string, q: { page: number; pageSize: number }) {
    const agencies = this.agencies(user, 'read');
    const canExecute = grantedScope(user.permissions, 'import', 'execute') !== null;
    if (!(await this.prisma.importBatch.findUnique({ where: { id }, select: { id: true } })))
      throw notFound('Import introuvable.');
    const where: Prisma.ImportRejectWhereInput = {
      importBatchId: id,
      OR: [{ agencyId: { in: agencies } }, ...(canExecute ? [{ agencyId: null }] : [])],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.importReject.findMany({
        where,
        orderBy: { rowNumber: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.importReject.count({ where }),
    ]);
    const items: ImportRejectView[] = rows.map((r) => ({
      id: r.id,
      rowNumber: r.rowNumber,
      errorCode: r.errorCode,
      errorMessage: r.errorMessage,
      payload: (r.payloadJson as Record<string, unknown> | null) ?? null,
    }));
    return { items, page: q.page, pageSize: q.pageSize, total };
  }
}
