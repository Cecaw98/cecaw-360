// Vidage de la base de TEST, et d'elle seule (garde : nom en _test ET marqueur CECAW360:TEST).
// TRUNCATE ne déclenche pas les triggers de ligne : c'est voulu pour une base de test ; la base
// DEMO se réinitialise uniquement par db:reset:demo, avec sa propre garde.
import pg from 'pg';
import { assertDatabaseKind } from './guard.ts';

export async function resetTestDatabase(url: string): Promise<{ name: string; tables: number }> {
  const name = await assertDatabaseKind(url, 'TEST');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const tables = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
    );
    const list = tables.rows.map((t) => `"${t.tablename.replaceAll('"', '""')}"`).join(', ');
    await client.query(`TRUNCATE TABLE ${list} RESTART IDENTITY`);
    return { name, tables: tables.rows.length };
  } finally {
    await client.end();
  }
}
