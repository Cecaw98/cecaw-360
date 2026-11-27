// Prépare la base de TEST (garde vérifiée) avec le seed « small » avant les scénarios.
import { assertDatabaseKind, loadRootEnv, requireEnv } from '@cecaw/database';
import { runSeed } from '@cecaw/database/seed';

export default async function globalSetup() {
  loadRootEnv();
  const url = requireEnv('TEST_DATABASE_URL');
  await assertDatabaseKind(url, 'TEST');
  await runSeed({ url, profile: 'small', quiet: true });
}
