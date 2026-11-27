// Point d'entrée : charge le .env racine, valide la configuration, démarre l'API.
import { loadRootEnv } from '@cecaw/database';
import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';

loadRootEnv();
const config = loadConfig();
const app = await buildApp({ config });

const shutdown = async (signal: string) => {
  app.log.info(`Arrêt demandé (${signal}).`);
  await app.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
  app.log.info(`CECAW 360 API — mode ${config.APP_MODE} — documentation : /docs`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
