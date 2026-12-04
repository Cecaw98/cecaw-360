// Tests de la base (cecaw360_test) : garde, seed idempotent, enums, protections append-only.
import * as shared from '@cecaw/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runSeed } from '../prisma/seed/run.ts';
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';
import {
  $Enums,
  type PrismaClient,
  createPrismaClient,
  isProtectionViolation,
  resetTestDatabase,
} from '../src/index.ts';

loadRootEnv();
const url = requireEnv('TEST_DATABASE_URL');
let prisma: PrismaClient;

async function counts() {
  const [users, scopes, roles, permissions, clients, prospects, locations] = await Promise.all([
    prisma.user.count(),
    prisma.userAgencyScope.count(),
    prisma.role.count(),
    prisma.permission.count(),
    prisma.clientReference.count(),
    prisma.prospect.count(),
    prisma.location.count(),
  ]);
  return { users, scopes, roles, permissions, clients, prospects, locations };
}

beforeAll(async () => {
  await assertDatabaseKind(url, 'TEST');
  await resetTestDatabase(url);
  prisma = createPrismaClient(url);
  await runSeed({ url, profile: 'small', quiet: true, anchor: 'today' });
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe("Garde d'environnement", () => {
  it('refuse la base de test pour une opération DEMO', async () => {
    await expect(assertDatabaseKind(url, 'DEMO')).rejects.toThrow(
      /n'est pas la base de démonstration/,
    );
  });

  it('refuse toute opération hors APP_MODE=DEMO', async () => {
    const previous = process.env.APP_MODE;
    process.env.APP_MODE = 'PRODUCTION';
    try {
      await expect(assertDatabaseKind(url, 'TEST')).rejects.toThrow(/APP_MODE/);
    } finally {
      process.env.APP_MODE = previous;
    }
  });
});

describe('Formulaires versionnés', () => {
  it('active la v3 Épargne mobile sans modifier les définitions historiques', async () => {
    const templates = await prisma.formTemplate.findMany({
      where: { code: 'FORM_MOBILE_SAVINGS_CONTROL' },
      orderBy: { version: 'asc' },
    });
    expect(templates.map((template) => template.version)).toEqual([1, 2, 3]);
    expect(templates.filter((template) => template.active).map((template) => template.version)).toEqual(
      [3],
    );
    expect(templates[2]!.schemaJson).toEqual(
      shared.serializableDefinition(shared.getForm('FORM_MOBILE_SAVINGS_CONTROL', 3)!),
    );
  });
});

describe('Seed de démonstration', () => {
  it('est idempotent : une seconde exécution ne crée aucun doublon', async () => {
    const before = await counts();
    await runSeed({ url, profile: 'small', quiet: true, anchor: 'today' });
    expect(await counts()).toEqual(before);
  });

  it('crée les profils et un périmètre explicite pour chaque utilisateur', async () => {
    expect(await prisma.role.count()).toBe(shared.ROLE_CODES.length);
    const withoutScope = await prisma.user.count({ where: { agencyScopes: { none: {} } } });
    expect(withoutScope).toBe(0);
    const agents = await prisma.user.count({
      where: { roles: { some: { role: { code: 'AGENT_TERRAIN' } } } },
    });
    expect(agents).toBe(15);
  });

  it('crée un portefeuille fictif multi-clients pour chaque collecteur Épargne mobile', async () => {
    const agencies = await prisma.agency.findMany({ select: { id: true, code: true } });
    for (const agency of agencies) {
      const clients = await prisma.clientReference.findMany({
        where: {
          agencyId: agency.id,
          sourceSystem: 'AUXOBANK',
          sourceClientId: { startsWith: `AX-DEMO-PORT-${agency.code}-` },
        },
        select: { status: true, assignedAgentId: true, collectorCode: true },
      });
      expect(clients).toHaveLength(4);
      expect(clients.every((client) => client.status === 'ACTIF')).toBe(true);
      expect(new Set(clients.map((client) => client.collectorCode)).size).toBe(1);
      expect(new Set(clients.map((client) => client.assignedAgentId)).size).toBe(1);
    }
  });

  it('rattache chaque lieu à l’agence de son propriétaire', async () => {
    const locations = await prisma.location.findMany();
    const clients = new Map(
      (await prisma.clientReference.findMany()).map((c) => [c.id, c.agencyId]),
    );
    const prospects = new Map((await prisma.prospect.findMany()).map((p) => [p.id, p.agencyId]));
    const guarantees = new Map(
      (await prisma.guaranteeReference.findMany({ include: { loan: true } })).map((g) => [
        g.id,
        g.loan.agencyId,
      ]),
    );
    const guarantors = new Map(
      (await prisma.guarantorReference.findMany({ include: { loan: true } })).map((g) => [
        g.id,
        g.loan.agencyId,
      ]),
    );
    const owners = {
      CLIENT: clients,
      PROSPECT: prospects,
      GUARANTEE: guarantees,
      GUARANTOR: guarantors,
    };
    for (const l of locations) {
      const owner = owners[l.ownerType].get(l.ownerId);
      expect(owner, `propriétaire du lieu ${l.id}`).toBe(l.agencyId);
    }
  });
});

describe('Enums Prisma alignés sur @cecaw/shared', () => {
  const pairs: [string, readonly string[], Record<string, string>][] = [
    ['RoleCode', shared.ROLE_CODES, $Enums.RoleCode],
    ['MissionStatus', shared.MISSION_STATUSES, $Enums.MissionStatus],
    ['MissionDomain', shared.MISSION_DOMAINS, $Enums.MissionDomain],
    ['ReportStatus', shared.REPORT_STATUSES, $Enums.ReportStatus],
    ['ReportReviewStatus', shared.REPORT_REVIEW_STATUSES, $Enums.ReportReviewStatus],
    ['GpsCoherenceStatus', shared.GPS_COHERENCE_STATUSES, $Enums.GpsCoherenceStatus],
    ['ProspectStatus', shared.PROSPECT_STATUSES, $Enums.ProspectStatus],
    ['LocationType', shared.LOCATION_TYPES, $Enums.LocationType],
    [
      'LocationVerificationStatus',
      shared.LOCATION_VERIFICATION_STATUSES,
      $Enums.LocationVerificationStatus,
    ],
    ['ActionStatus', shared.ACTION_STATUSES, $Enums.ActionStatus],
    [
      'PromiseVerificationOutcome',
      shared.PROMISE_VERIFICATION_OUTCOMES,
      $Enums.PromiseVerificationOutcome,
    ],
    ['DiscrepancyKind', shared.DISCREPANCY_KINDS, $Enums.DiscrepancyKind],
    ['SourceSystem', shared.SOURCE_SYSTEMS, $Enums.SourceSystem],
  ];
  it.each(pairs)('%s', (_name, sharedValues, prismaEnum) => {
    expect(Object.values(prismaEnum).sort()).toEqual([...sharedValues].sort());
  });
});

describe('Protections en écriture (triggers)', () => {
  async function makeSubmittedReport() {
    const agency = await prisma.agency.findFirstOrThrow({ where: { code: 'AG-01' } });
    const agent = await prisma.user.findFirstOrThrow({ where: { employeeCode: 'AGT-001' } });
    const form = await prisma.formTemplate.upsert({
      where: { code_version: { code: 'FORM_TEST', version: 1 } },
      create: { code: 'FORM_TEST', name: 'Formulaire de test', version: 1, schemaJson: {} },
      update: {},
    });
    const type = await prisma.missionType.upsert({
      where: { code: 'TEST_TYPE' },
      create: {
        code: 'TEST_TYPE',
        name: 'Type de test',
        domain: 'PROSPECTION',
        formTemplateId: form.id,
      },
      update: {},
    });
    const mission = await prisma.mission.create({
      data: {
        reference: `MIS-TEST-${crypto.randomUUID()}`,
        missionTypeId: type.id,
        title: 'Mission de test',
        agencyId: agency.id,
        targetType: 'AGENT',
        targetId: agent.id,
        status: 'REPORT_SUBMITTED',
      },
    });
    return prisma.report.create({
      data: {
        missionId: mission.id,
        authorId: agent.id,
        formTemplateId: form.id,
        formVersion: 1,
        status: 'SUBMITTED',
        payloadJson: { observations: 'Constat initial' },
        submittedAtServer: new Date(),
        immutableHash: 'a'.repeat(64),
        versions: {
          create: {
            versionNumber: 1,
            payloadJson: { observations: 'Constat initial' },
            hash: 'a'.repeat(64),
            kind: 'INITIAL',
            createdById: agent.id,
          },
        },
      },
      include: { versions: true },
    });
  }

  it('refuse la modification du contenu d’un rapport soumis', async () => {
    const report = await makeSubmittedReport();
    const err = await prisma.report
      .update({ where: { id: report.id }, data: { payloadJson: { observations: 'Réécrit' } } })
      .catch((e: unknown) => e);
    expect(isProtectionViolation(err)).toBe(true);
    const fresh = await prisma.report.findUniqueOrThrow({ where: { id: report.id } });
    expect(fresh.payloadJson).toEqual({ observations: 'Constat initial' });
  });

  it('autorise la revue hiérarchique d’un rapport soumis', async () => {
    const report = await makeSubmittedReport();
    const updated = await prisma.report.update({
      where: { id: report.id },
      data: { verificationStatus: 'REVIEWED', verificationReason: 'Relu par le superviseur' },
    });
    expect(updated.verificationStatus).toBe('REVIEWED');
  });

  it('refuse la suppression d’un rapport soumis', async () => {
    const report = await makeSubmittedReport();
    const err = await prisma.report.delete({ where: { id: report.id } }).catch((e: unknown) => e);
    expect(isProtectionViolation(err)).toBe(true);
  });

  it('refuse toute modification ou suppression d’une version de rapport', async () => {
    const report = await makeSubmittedReport();
    const version = report.versions[0]!;
    const upd = await prisma.reportVersion
      .update({ where: { id: version.id }, data: { hash: 'b'.repeat(64) } })
      .catch((e: unknown) => e);
    const del = await prisma.reportVersion
      .delete({ where: { id: version.id } })
      .catch((e: unknown) => e);
    expect(isProtectionViolation(upd)).toBe(true);
    expect(isProtectionViolation(del)).toBe(true);
  });

  it('refuse toute modification ou suppression d’un événement d’audit', async () => {
    const event = await prisma.auditEvent.create({
      data: { action: 'TEST', entityType: 'Test', eventHash: crypto.randomUUID() },
    });
    const upd = await prisma.auditEvent
      .update({ where: { id: event.id }, data: { action: 'FALSIFIE' } })
      .catch((e: unknown) => e);
    const del = await prisma.auditEvent
      .delete({ where: { id: event.id } })
      .catch((e: unknown) => e);
    expect(isProtectionViolation(upd)).toBe(true);
    expect(isProtectionViolation(del)).toBe(true);
  });
});
