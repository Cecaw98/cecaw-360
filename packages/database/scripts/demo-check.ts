// pnpm demo:check — vérifications de la base de démonstration.
// Étape 1 : garde, migrations, volumes des référentiels, comptes et périmètres explicites.
// Complété aux étapes suivantes (missions, rapports, KPI K06–K08 = 62,5 % / 40 % / 45, répétabilité).
import { ROLE_CODES } from '@cecaw/shared';
import { createPrismaClient } from '../src/index.ts';
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';

loadRootEnv();
const url = requireEnv('DATABASE_URL');
const name = await assertDatabaseKind(url, 'DEMO');
const prisma = createPrismaClient(url);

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
