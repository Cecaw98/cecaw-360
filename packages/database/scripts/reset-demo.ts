// Réinitialise la base DEMO : supprime et recrée le schéma, puis réapplique toutes les migrations.
// Garde obligatoire AVANT toute suppression (règle 13, §6.8). Le seed se lance ensuite à part
// (pnpm db:seed).
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';
import { runPrisma } from '../src/run-prisma.ts';

loadRootEnv();

const url = requireEnv('DATABASE_URL');
const name = await assertDatabaseKind(url, 'DEMO');
console.log(`Base ciblée : « ${name} » (marqueur DEMO vérifié). Réinitialisation…`);

const status = runPrisma(['migrate', 'reset', '--force'], { ...process.env, DATABASE_URL: url });
if (status !== 0) process.exit(status);
console.log(`Base « ${name} » réinitialisée. Lancer maintenant : pnpm db:seed`);
