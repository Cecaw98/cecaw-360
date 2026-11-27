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
