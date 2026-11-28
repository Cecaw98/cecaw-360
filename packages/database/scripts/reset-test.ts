// Vide la base de TEST (et uniquement elle) pour repartir d'un état propre entre deux campagnes
// de tests. Garde obligatoire : nom terminé par _test ET marqueur CECAW360:TEST.
// TRUNCATE ne déclenche pas les triggers de ligne : c'est voulu pour une base de test, et ce
// script refuse toute autre base (la base DEMO se réinitialise par db:reset:demo).
import pg from 'pg';
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { assertDatabaseKind } from '../src/guard.ts';

loadRootEnv();
const url = requireEnv('TEST_DATABASE_URL');
const name = await assertDatabaseKind(url, 'TEST');

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const tables = await client.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  const list = tables.rows.map((t) => `"${t.tablename.replaceAll('"', '""')}"`).join(', ');
  await client.query(`TRUNCATE TABLE ${list} RESTART IDENTITY`);
  console.log(
    `Base de test « ${name} » vidée (${tables.rows.length} tables). Lancer : pnpm db:seed -- --test`,
  );
} finally {
  await client.end();
}
