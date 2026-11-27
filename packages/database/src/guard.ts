// Garde d'environnement (règle 13, §6.8) : avant toute écriture massive ou suppression,
// vérifier EXPLICITEMENT que la base ciblée est une base de démonstration ou de test.
//
// Trois contrôles cumulatifs, sans contournement :
// 1. APP_MODE === 'DEMO' ;
// 2. le nom de la base correspond au nom attendu ;
// 3. la base porte le marqueur posé par `db:setup` (COMMENT ON DATABASE), qui survit aux
//    réinitialisations de schéma et ne peut pas être imité par une simple variable.
import pg from 'pg';
import { databaseNameOf, requireEnv } from './env.ts';

export const DATABASE_MARKERS = {
  DEMO: 'CECAW360:DEMO',
  SHADOW: 'CECAW360:SHADOW',
  TEST: 'CECAW360:TEST',
} as const;
export type DatabaseKind = keyof typeof DATABASE_MARKERS;

export class EnvironmentGuardError extends Error {
  override name = 'EnvironmentGuardError';
}

export async function readDatabaseMarker(url: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const res = await client.query<{ marker: string | null }>(
      "SELECT shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname = current_database()",
    );
    return res.rows[0]?.marker ?? null;
  } finally {
    await client.end();
  }
}

export async function assertDatabaseKind(url: string, kind: 'DEMO' | 'TEST'): Promise<string> {
  if (process.env.APP_MODE !== 'DEMO') {
    throw new EnvironmentGuardError(
      `Opération refusée : APP_MODE vaut « ${process.env.APP_MODE ?? '(vide)'} », DEMO attendu.`,
    );
  }
  const name = databaseNameOf(url);
  if (kind === 'DEMO') {
    const expected = requireEnv('DEMO_DATABASE_NAME');
    if (name !== expected) {
      throw new EnvironmentGuardError(
        `Opération refusée : la base ciblée « ${name} » n'est pas la base de démonstration « ${expected} ».`,
      );
    }
  } else if (!name.endsWith('_test')) {
    throw new EnvironmentGuardError(
      `Opération refusée : la base de test doit avoir un nom terminé par « _test » (reçu « ${name} »).`,
    );
  }
  const marker = await readDatabaseMarker(url);
  if (marker !== DATABASE_MARKERS[kind]) {
    throw new EnvironmentGuardError(
      `Opération refusée : la base « ${name} » ne porte pas le marqueur ${DATABASE_MARKERS[kind]} ` +
        `(lancer « pnpm db:setup »).`,
    );
  }
  return name;
}
