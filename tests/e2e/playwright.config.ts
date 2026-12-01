// Tests E2E : l'API est démarrée sur la base de TEST (cecaw360_test), jamais sur la base DEMO.
// Les applications web (3000) et mobile (3001) sont servies en mode développement.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const root = resolve(import.meta.dirname, '../..');
if (existsSync(resolve(root, '.env'))) process.loadEnvFile(resolve(root, '.env'));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL manquant (voir .env.example).');

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './global-setup.ts',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
  },
  projects: [
    // Scénario du 17 décembre : joué en premier, sur la base fraîchement ensemencée, pour que les
    // chiffres pédagogiques (62,5 % / 40 % / 45) soient exacts. Les autres projets en dépendent ;
    // `--no-deps` permet de lancer un projet seul.
    { name: 'demo', testDir: './demo', testMatch: /.*\.spec\.ts/ },
    { name: 'cross', testMatch: /cross\..*\.spec\.ts/, dependencies: ['demo'] },
    {
      name: 'web',
      testMatch: /web\..*\.spec\.ts/,
      dependencies: ['demo'],
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3000' },
    },
    {
      name: 'mobile',
      testMatch: /mobile\..*\.spec\.ts/,
      dependencies: ['demo'],
      // Smartphone Android modeste (petite résolution).
      use: {
        ...devices['Galaxy S9+'],
        viewport: { width: 360, height: 740 },
        baseURL: 'http://localhost:3001',
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @cecaw/api exec tsx src/server.ts',
      cwd: root,
      url: 'http://localhost:4000/api/v1/health',
      // Les tests enchaînent de nombreuses connexions depuis la même IP : limite relevée ici seulement
      // (la limitation elle-même est couverte par apps/api/test/rate-limit.test.ts).
      env: {
        DATABASE_URL: testDatabaseUrl,
        LOG_LEVEL: 'warn',
        LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @cecaw/web dev',
      cwd: root,
      url: 'http://localhost:3000/login',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Version construite servie en prévisualisation : manifeste et service worker réels.
      command: 'pnpm --filter @cecaw/mobile build && pnpm --filter @cecaw/mobile preview',
      cwd: root,
      url: 'http://localhost:3001/login',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
