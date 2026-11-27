// Applique les migrations versionnées (prisma migrate deploy) après contrôle de la garde
// d'environnement. Jamais de `prisma db push` (§3.13).
// Usage : pnpm db:migrate            → base DEMO (DATABASE_URL)
//         pnpm db:migrate -- --test  → base de test (TEST_DATABASE_URL)
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';
import { runPrisma } from '../src/run-prisma.ts';

loadRootEnv();

const test = process.argv.includes('--test');
const url = requireEnv(test ? 'TEST_DATABASE_URL' : 'DATABASE_URL');
const name = await assertDatabaseKind(url, test ? 'TEST' : 'DEMO');
console.log(`Migrations appliquées sur la base « ${name} »…`);
process.exit(runPrisma(['migrate', 'deploy'], { ...process.env, DATABASE_URL: url }));
