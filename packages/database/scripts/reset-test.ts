// Vide la base de TEST (et uniquement elle) pour repartir d'un état propre entre deux campagnes
// de tests. La garde est appliquée par resetTestDatabase (nom en _test ET marqueur CECAW360:TEST).
import { loadRootEnv, requireEnv } from '../src/env.ts';
import { resetTestDatabase } from '../src/reset-test.ts';

loadRootEnv();
const { name, tables } = await resetTestDatabase(requireEnv('TEST_DATABASE_URL'));
console.log(`Base de test « ${name} » vidée (${tables} tables). Lancer : pnpm db:seed -- --test`);
