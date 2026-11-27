// Crée (idempotent) le rôle applicatif et les bases DEMO, SHADOW et TEST, et pose leur marqueur.
// S'exécute avec le compte superutilisateur (POSTGRES_ADMIN_URL), uniquement en APP_MODE=DEMO.
// Ne supprime jamais rien.
import pg from 'pg';
import { databaseNameOf, loadRootEnv, requireEnv } from '../src/env.ts';
import { DATABASE_MARKERS, type DatabaseKind } from '../src/guard.ts';

loadRootEnv();

if (process.env.APP_MODE !== 'DEMO') {
  console.error('Refusé : db:setup ne s’exécute qu’en APP_MODE=DEMO.');
  process.exit(1);
}

const adminUrl = requireEnv('POSTGRES_ADMIN_URL');
const appUser = requireEnv('DB_APP_USER');
const appPassword = requireEnv('DB_APP_PASSWORD');

const targets: { kind: DatabaseKind; name: string }[] = [
  { kind: 'DEMO', name: databaseNameOf(requireEnv('DATABASE_URL')) },
  { kind: 'SHADOW', name: databaseNameOf(requireEnv('SHADOW_DATABASE_URL')) },
  { kind: 'TEST', name: databaseNameOf(requireEnv('TEST_DATABASE_URL')) },
];

const IDENT = /^[a-z_][a-z0-9_]*$/;
for (const name of [appUser, ...targets.map((t) => t.name)]) {
  if (!IDENT.test(name)) {
    console.error(`Refusé : identifiant PostgreSQL invalide « ${name} ».`);
    process.exit(1);
  }
}
if (targets.find((t) => t.kind === 'DEMO')?.name !== requireEnv('DEMO_DATABASE_NAME')) {
  console.error('Refusé : DATABASE_URL ne désigne pas DEMO_DATABASE_NAME.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: adminUrl });
await client.connect();
try {
  const role = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [appUser]);
  // Le mot de passe passe par un littéral échappé par le serveur (format %L), jamais concaténé brut.
  const pw = await client.query<{ q: string }>("SELECT format('%L', $1::text) AS q", [appPassword]);
  const pwLiteral = pw.rows[0]!.q;
  if (role.rowCount === 0) {
    await client.query(
      `CREATE ROLE ${appUser} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${pwLiteral}`,
    );
    console.log(`Rôle « ${appUser} » créé.`);
  } else {
    await client.query(
      `ALTER ROLE ${appUser} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${pwLiteral}`,
    );
    console.log(`Rôle « ${appUser} » déjà présent : attributs et mot de passe alignés sur .env.`);
  }

  for (const { kind, name } of targets) {
    const exists = await client.query<{ owner: string; marker: string | null }>(
      `SELECT pg_get_userbyid(datdba) AS owner, shobj_description(oid, 'pg_database') AS marker
         FROM pg_database WHERE datname = $1`,
      [name],
    );
    const current = exists.rows[0];
    if (!current) {
      await client.query(
        `CREATE DATABASE ${name} OWNER ${appUser} ENCODING 'UTF8' TEMPLATE template0`,
      );
      console.log(`Base « ${name} » créée.`);
    } else {
      if (current.marker && current.marker !== DATABASE_MARKERS[kind]) {
        console.error(
          `Refusé : la base « ${name} » existe déjà avec le marqueur « ${current.marker} » ` +
            `(attendu ${DATABASE_MARKERS[kind]}).`,
        );
        process.exit(1);
      }
      if (current.owner !== appUser) {
        await client.query(`ALTER DATABASE ${name} OWNER TO ${appUser}`);
      }
      console.log(`Base « ${name} » déjà présente.`);
    }
    await client.query(`COMMENT ON DATABASE ${name} IS '${DATABASE_MARKERS[kind]}'`);
    await client.query(`REVOKE ALL ON DATABASE ${name} FROM PUBLIC`);
    await client.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${name} TO ${appUser}`);
  }
  console.log('Configuration PostgreSQL terminée.');
} finally {
  await client.end();
}
