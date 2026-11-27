// Seed de démonstration CECAW 360 (§6, D-006, D-007, D-012).
// - Garde obligatoire : APP_MODE=DEMO, base DEMO (ou _test avec --test), marqueur vérifié.
// - Reproductible (graine SEED_RANDOM) et idempotent (identifiants déterministes, upsert / skipDuplicates).
// - Incrémental : chaque étape du plan ajoute ses données (étape 1 : référentiels, comptes, clientèle).
// Usage : pnpm db:seed            → base DEMO, profil SEED_PROFILE (full par défaut)
//         pnpm db:seed -- --test  → base de test, profil small
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';
import { runSeed } from './seed/run.ts';

loadRootEnv();
const test = process.argv.includes('--test');
const url = requireEnv(test ? 'TEST_DATABASE_URL' : 'DATABASE_URL');
const name = await assertDatabaseKind(url, test ? 'TEST' : 'DEMO');
const profile = process.env.SEED_PROFILE === 'small' || test ? 'small' : 'full';
console.log(`Seed de démonstration sur la base « ${name} »…`);
await runSeed({ url, profile });
console.log('Seed terminé.');
