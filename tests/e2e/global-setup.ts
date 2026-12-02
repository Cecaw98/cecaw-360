// Prépare la base de TEST (garde vérifiée) : elle est vidée puis remplie par le seed « small »,
// pour que les scénarios ne dépendent pas des données laissées par les campagnes précédentes
// (tests d'intégration de l'API sur la même base).
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { assertDatabaseKind, loadRootEnv, requireEnv } from '@cecaw/database';
import { runSeed } from '@cecaw/database/seed';

export default async function globalSetup() {
  loadRootEnv();
  const url = requireEnv('TEST_DATABASE_URL');
  await assertDatabaseKind(url, 'TEST');
  // Le script de vidage revérifie lui-même que la base est une base de test (nom + marqueur).
  execSync('pnpm --filter @cecaw/database db:reset:test', {
    cwd: resolve(import.meta.dirname, '../..'),
    stdio: 'ignore',
  });
  await runSeed({ url, profile: 'small', quiet: true, anchor: 'today' });
}
