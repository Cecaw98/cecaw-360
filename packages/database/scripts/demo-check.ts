// pnpm demo:check — vérifications de la base de démonstration.
// Étape 1 : garde, migrations, volumes des référentiels, comptes et périmètres explicites.
// Étape 4 : contre-vérifications, actions, recouvrement (jeu 120 / 75 / 48 / 45 recalculé en SQL).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ROLE_CODES, canonicalJson, coveragePeriod, doualaDayKey } from '@cecaw/shared';
import { anchorDate } from '../prisma/seed/random.ts';
import { createPrismaClient } from '../src/index.ts';
import { findRepoRoot, loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';

loadRootEnv();
const url = requireEnv('DATABASE_URL');
const name = await assertDatabaseKind(url, 'DEMO');
const prisma = createPrismaClient(url);
const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');

type Check = { label: string; ok: boolean; detail: string };
const checks: Check[] = [];
const check = (label: string, ok: boolean, detail: string) => checks.push({ label, ok, detail });

try {
  const pending = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "_prisma_migrations" WHERE finished_at IS NULL`;
  check(
    'Migrations terminées',
    Number(pending[0]?.n ?? 0) === 0,
    `${pending[0]?.n ?? 0} migration(s) inachevée(s)`,
  );

  const [regions, agencies, users, clients, prospects, locations] = await Promise.all([
    prisma.region.count(),
    prisma.agency.count(),
    prisma.user.count(),
    prisma.clientReference.count(),
    prisma.prospect.count(),
    prisma.location.count(),
  ]);
  check('3 régions', regions === 3, `${regions}`);
  check('6 agences', agencies === 6, `${agencies}`);
  check('≥ 200 clients (§6.3)', clients >= 200, `${clients}`);
  check('≥ 80 prospects (§6.3)', prospects >= 80, `${prospects}`);
  check('≥ 150 lieux (§6.3)', locations >= 150, `${locations}`);

  for (const role of ROLE_CODES) {
    const n = await prisma.user.count({ where: { roles: { some: { role: { code: role } } } } });
    check(`Compte(s) ${role}`, n > 0, `${n}`);
  }
  const agents = await prisma.user.count({
    where: { roles: { some: { role: { code: 'AGENT_TERRAIN' } } } },
  });
  check('15 agents terrain (§6.2)', agents === 15, `${agents}`);

  const withoutScope = await prisma.user.count({ where: { agencyScopes: { none: {} } } });
  check(
    'Périmètre explicite pour chaque utilisateur',
    withoutScope === 0,
    `${withoutScope} sans périmètre (sur ${users})`,
  );

  const orphanLocations = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "Location" l
    LEFT JOIN "ClientReference" c ON l."ownerType" = 'CLIENT' AND c.id = l."ownerId"
    LEFT JOIN "Prospect" p ON l."ownerType" = 'PROSPECT' AND p.id = l."ownerId"
    WHERE COALESCE(c."agencyId", p."agencyId") IS DISTINCT FROM l."agencyId"`;
  check(
    'Lieux rattachés à l’agence de leur propriétaire',
    Number(orphanLocations[0]?.n) === 0,
    `${orphanLocations[0]?.n} incohérence(s)`,
  );

  // --- Étape 2 : missions (§6.4, D-012, D-013) -------------------------------------------
  const missions = await prisma.mission.count();
  check('≥ 120 missions (§6.4)', missions >= 120, `${missions}`);
  const byStatus = new Map(
    (await prisma.mission.groupBy({ by: ['status'], _count: true })).map((g) => [
      g.status,
      g._count,
    ]),
  );
  for (const s of [
    'PLANNED',
    'ASSIGNED',
    'REPORT_SUBMITTED',
    'CLOSED',
    'POSTPONED',
    'CANCELLED',
  ] as const) {
    check(`Missions au statut ${s} (§6.4)`, (byStatus.get(s) ?? 0) > 0, `${byStatus.get(s) ?? 0}`);
  }
  const domains = await prisma.missionType.findMany({
    where: { missions: { some: {} } },
    select: { domain: true },
    distinct: ['domain'],
  });
  check(
    'Domaines représentés (hors contre-vérification, étape 4)',
    domains.length >= 5,
    domains.map((d) => d.domain).join(', '),
  );
  const [noCancelReason, noPostponeReason, noSpontReason, spontaneous, late] = await Promise.all([
    prisma.mission.count({ where: { status: 'CANCELLED', cancellationReason: null } }),
    prisma.mission.count({ where: { status: 'POSTPONED', postponedReason: null } }),
    prisma.mission.count({ where: { spontaneous: true, spontaneousReason: null } }),
    prisma.mission.count({ where: { spontaneous: true } }),
    prisma.mission.count({
      where: {
        scheduledEndAt: { lt: new Date() },
        status: { in: ['PLANNED', 'DECLARED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'] },
      },
    }),
  ]);
  check('Annulations motivées', noCancelReason === 0, `${noCancelReason} sans motif`);
  check('Reports motivés', noPostponeReason === 0, `${noPostponeReason} sans motif`);
  check(
    'Sorties spontanées motivées',
    spontaneous > 0 && noSpontReason === 0,
    `${spontaneous} dont ${noSpontReason} sans motif`,
  );
  check('Missions en retard présentes', late > 0, `${late}`);

  const wrongTarget = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "Mission" m
    LEFT JOIN "ClientReference" c ON m."targetType" = 'CLIENT' AND c.id = m."targetId"
    LEFT JOIN "Prospect" p ON m."targetType" = 'PROSPECT' AND p.id = m."targetId"
    WHERE m."targetType" IN ('CLIENT', 'PROSPECT')
      AND COALESCE(c."agencyId", p."agencyId") IS DISTINCT FROM m."agencyId"`;
  check(
    'Cible de chaque mission dans son agence',
    Number(wrongTarget[0]?.n) === 0,
    `${wrongTarget[0]?.n} incohérence(s)`,
  );

  const assigneeOutOfScope = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "Mission" m
    WHERE m."assignedToId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "UserAgencyScope" s WHERE s."userId" = m."assignedToId" AND s."agencyId" = m."agencyId")`;
  check(
    'Agent affecté habilité sur l’agence',
    Number(assigneeOutOfScope[0]?.n) === 0,
    `${assigneeOutOfScope[0]?.n} incohérence(s)`,
  );

  const assignmentMismatch = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "Mission" m
    WHERE m."assignedToId" IS NOT NULL AND m.status <> 'CANCELLED' AND (
      SELECT count(*) FROM "MissionAssignment" a WHERE a."missionId" = m.id AND a."revokedAt" IS NULL AND a."agentId" = m."assignedToId") <> 1`;
  check(
    'Une affectation active cohérente par mission',
    Number(assignmentMismatch[0]?.n) === 0,
    `${assignmentMismatch[0]?.n} incohérence(s)`,
  );

  const noHistory = await prisma.mission.count({ where: { statusHistory: { none: {} } } });
  check(
    'Historique de statut pour chaque mission',
    noHistory === 0,
    `${noHistory} sans historique`,
  );

  // --- Étape 3 : visites, rapports figés, preuves (§6.5, §4.18) ----------------------------
  const forms = await prisma.formTemplate.count({ where: { active: true } });
  check('Formulaires métier actifs (§4.9)', forms >= 7, `${forms}`);

  const doneWithoutReport = await prisma.mission.count({
    where: {
      status: { in: ['REPORT_SUBMITTED', 'CLOSED'] },
      reports: { none: { status: 'SUBMITTED' } },
    },
  });
  check(
    'Rapport soumis pour chaque mission réalisée',
    doneWithoutReport === 0,
    `${doneWithoutReport} sans rapport`,
  );

  const coherence = new Map(
    (
      await prisma.report.groupBy({
        by: ['gpsCoherenceStatus'],
        where: { status: 'SUBMITTED' },
        _count: true,
      })
    ).map((g) => [g.gpsCoherenceStatus, g._count]),
  );
  for (const s of [
    'ON_SITE_COHERENT',
    'LATE_REPORT',
    'GPS_UNAVAILABLE',
    'GPS_INACCURATE',
    'OFF_SITE_REVIEW',
  ] as const) {
    check(`Rapports ${s} (§6.5)`, (coherence.get(s) ?? 0) > 0, `${coherence.get(s) ?? 0}`);
  }

  // Intégrité : chaque version initiale est re-hachée et comparée (même fonction que l'API).
  const versions = await prisma.reportVersion.findMany({
    where: { kind: 'INITIAL' },
    select: { hash: true, payloadJson: true, report: { select: { immutableHash: true } } },
  });
  const broken = versions.filter(
    (v) => sha256(canonicalJson(v.payloadJson)) !== v.hash || v.hash !== v.report.immutableHash,
  ).length;
  check(
    'Empreintes SHA-256 des rapports vérifiées',
    versions.length > 0 && broken === 0,
    `${versions.length} vérifiées, ${broken} invalide(s)`,
  );

  const evidence = await prisma.evidence.findMany({ select: { storageKey: true, sha256: true } });
  const storageRoot = resolve(
    findRepoRoot(),
    process.env.EVIDENCE_STORAGE_DIR ?? './storage/evidence',
  );
  let missingFiles = 0;
  for (const e of evidence) {
    const data = await readFile(resolve(storageRoot, e.storageKey)).catch(() => null);
    if (!data || sha256(data) !== e.sha256) missingFiles += 1;
  }
  check(
    'Photos présentes en stockage privé et intègres',
    evidence.length > 0 && missingFiles === 0,
    `${evidence.length} photos, ${missingFiles} manquante(s) ou altérée(s)`,
  );

  // Étape 4, lot 4.1 — contre-vérifications (§6.5, §4.19).
  const cvs = await prisma.counterVerification.findMany({
    select: {
      status: true,
      supervisorId: true,
      findingsJson: true,
      originalReport: { select: { authorId: true } },
      originalMission: { select: { assignedToId: true } },
    },
  });
  const overallOf = (f: unknown) => (f as { overall?: string } | null)?.overall;
  const concordant = cvs.filter((c) => overallOf(c.findingsJson) === 'CONCORDANT').length;
  const divergent = cvs.filter((c) => overallOf(c.findingsJson) === 'DIVERGENT').length;
  const toDo = cvs.filter((c) => c.status === 'DRAFT').length;
  check('Contre-vérifications concordantes (§6.5)', concordant > 0, `${concordant}`);
  check('Contre-vérifications divergentes (§6.5)', divergent > 0, `${divergent}`);
  check('Contre-visites à réaliser', toDo > 0, `${toDo}`);
  const selfControl = cvs.filter(
    (c) =>
      c.supervisorId === c.originalReport.authorId ||
      c.supervisorId === c.originalMission.assignedToId,
  ).length;
  check('Aucun auto-contrôle (§4.19)', selfControl === 0, `${selfControl} cas`);
  const submittedWithoutFindings = cvs.filter(
    (c) => c.status === 'SUBMITTED' && !overallOf(c.findingsJson),
  ).length;
  check(
    'Contre-vérifications soumises avec comparaison',
    submittedWithoutFindings === 0,
    `${submittedWithoutFindings} sans comparaison`,
  );

  // Étape 4, lot 4.2 — actions de suivi (§6.5, D-025).
  const now = new Date();
  const actionStates = new Map(
    (await prisma.followUpAction.groupBy({ by: ['status'], _count: true })).map((g) => [
      g.status,
      g._count,
    ]),
  );
  for (const s of ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED', 'CLOSED'] as const)
    check(
      `Actions au statut ${s} (§6.5)`,
      (actionStates.get(s) ?? 0) > 0,
      `${actionStates.get(s) ?? 0}`,
    );
  const overdueActions = await prisma.followUpAction.count({
    where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueAt: { lt: now } },
  });
  check('Actions échues (§6.5)', overdueActions > 0, `${overdueActions}`);
  check(
    'Actions escaladées',
    (await prisma.followUpAction.count({ where: { escalatedAt: { not: null } } })) > 0,
    'au moins une',
  );
  check(
    'Actions correctives liées à un écart',
    (await prisma.verificationDiscrepancy.count({ where: { actionId: { not: null } } })) > 0,
    'au moins une',
  );
  const selfVerified = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "FollowUpAction" WHERE "verifiedById" = "assignedToId"`;
  check(
    'Aucune action vérifiée par son responsable',
    Number(selfVerified[0]?.n ?? 0) === 0,
    `${selfVerified[0]?.n ?? 0} cas`,
  );
  const actionsWithoutHistory = await prisma.followUpAction.count({
    where: { history: { none: {} } },
  });
  check(
    'Historique pour chaque action',
    actionsWithoutHistory === 0,
    `${actionsWithoutHistory} sans historique`,
  );

  // Étape 4, lot 4.3 — jeu de recouvrement (D-006, D-019), recalculé ici par une requête SQL
  // indépendante de l'API : 120 débiteurs, 75 avec action, 48 contactés, 45 sans action.
  const referenceDay = doualaDayKey(anchorDate());
  const period = coveragePeriod(referenceDay);
  const recovery = await prisma.$queryRaw<
    { snapshot: Date | null; p: number; a: number; c: number }[]
  >`
    WITH last AS (SELECT max("snapshotDate") AS d FROM "DebtorSnapshot"),
    pop AS (
      SELECT DISTINCT s."clientId" FROM "DebtorSnapshot" s, last WHERE s."snapshotDate" = last.d
    ),
    hits AS (
      SELECT m."targetId" AS client, bool_or(coalesce(v."contactEffective", false)) AS contact
      FROM "Report" r
      JOIN "Mission" m ON m.id = r."missionId"
      JOIN "MissionType" t ON t.id = m."missionTypeId"
      LEFT JOIN "Visit" v ON v.id = r."visitId"
      WHERE r.status = 'SUBMITTED' AND t.domain = 'RECOVERY' AND m."targetType" = 'CLIENT'
        AND r."submittedAtServer" >= ${new Date(period.from)}
        AND r."submittedAtServer" < ${new Date(period.to)}
      GROUP BY m."targetId"
    )
    SELECT (SELECT d FROM last) AS snapshot,
           (SELECT count(*)::int FROM pop) AS p,
           (SELECT count(*)::int FROM pop JOIN hits h ON h.client = pop."clientId") AS a,
           (SELECT count(*)::int FROM pop JOIN hits h ON h.client = pop."clientId" AND h.contact) AS c`;
  const r = recovery[0]!;
  const pct = (n: number) => (r.p ? `${((n / r.p) * 100).toFixed(1)} %` : '—');
  const snapshotDay = r.snapshot ? r.snapshot.toISOString().slice(0, 10) : 'aucun';
  check(`Jeu de recouvrement : 120 débiteurs (snapshot ${snapshotDay})`, r.p === 120, `${r.p}`);
  check(
    `Débiteurs avec action, période de 30 j au ${referenceDay} = 75 (62,5 %)`,
    r.a === 75,
    `${r.a} (${pct(r.a)})`,
  );
  check('Débiteurs effectivement contactés = 48 (40 %)', r.c === 48, `${r.c} (${pct(r.c)})`);
  check('Débiteurs sans action = 45', r.p - r.a === 45, `${r.p - r.a}`);
  const multiLoan = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (
      SELECT "clientId" FROM "DebtorSnapshot"
      WHERE "snapshotDate" = (SELECT max("snapshotDate") FROM "DebtorSnapshot")
      GROUP BY "clientId" HAVING count(*) > 1) x`;
  check(
    'Débiteurs à plusieurs crédits (preuve du comptage distinct)',
    (multiLoan[0]?.n ?? 0) > 0,
    `${multiLoan[0]?.n ?? 0}`,
  );
  const snapshotDates = await prisma.debtorSnapshot.findMany({
    distinct: ['snapshotDate'],
    select: { snapshotDate: true },
  });
  check('Snapshots mensuels (D-012)', snapshotDates.length === 6, `${snapshotDates.length}`);
  const byOutcome = await prisma.paymentPromise.groupBy({
    by: ['verificationOutcome'],
    _count: true,
  });
  check(
    'Promesses vérifiées et à vérifier (D-002)',
    byOutcome.some((g) => g.verificationOutcome === null) &&
      byOutcome.some((g) => g.verificationOutcome === 'HONORED'),
    byOutcome
      .map((g) => `${g.verificationOutcome ?? 'sans vérification'} : ${g._count}`)
      .join(', '),
  );
  const promisesSelfVerified = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "PaymentPromise" WHERE "verifiedById" = "recordedById"`;
  check(
    'Aucune promesse vérifiée par son auteur',
    (promisesSelfVerified[0]?.n ?? 1) === 0,
    `${promisesSelfVerified[0]?.n ?? '?'} cas`,
  );
} finally {
  await prisma.$disconnect();
}

console.log(`demo:check — base « ${name} »`);
for (const c of checks) console.log(`${c.ok ? '✅' : '❌'} ${c.label} (${c.detail})`);
const failed = checks.filter((c) => !c.ok).length;
console.log(
  failed === 0 ? 'Tous les contrôles sont satisfaits.' : `${failed} contrôle(s) en échec.`,
);
process.exit(failed === 0 ? 0 : 1);
