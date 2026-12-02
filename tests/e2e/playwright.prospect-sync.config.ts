// Recette isolée : laisse la démonstration locale 3000/3001/4000 accessible à l’utilisateur.
import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const root = resolve(import.meta.dirname, '../..');
if (existsSync(resolve(root, '.env'))) process.loadEnvFile(resolve(root, '.env'));
if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL requis.');
process.env.CECAW_TEST_API_URL = 'http://localhost:4100/api/v1';
process.env.CECAW_TEST_MOBILE_URL = 'http://localhost:3101';
process.env.CECAW_TEST_WEB_URL = 'http://localhost:3100';
const tsConfig = JSON.parse(readFileSync(resolve(root, 'apps/web/tsconfig.json'), 'utf8'));
tsConfig.include = tsConfig.include.filter((p: string) => !p.startsWith('.next/'));
tsConfig.include.push('.next-field-tests/types/**/*.ts', '.next-field-tests/dev/types/**/*.ts');
writeFileSync(resolve(root, 'apps/web/tsconfig.e2e.local.json'), JSON.stringify(tsConfig, null, 2));
export default defineConfig({
  testDir: './specs',
  testMatch: [
    'mobile.prospect-sync.spec.ts',
    'cross.t04-offline.spec.ts',
    'field-workspace.spec.ts',
  ],
  workers: 1,
  globalSetup: './global-setup.ts',
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:3101',
    locale: 'fr-FR',
    timezoneId: 'Africa/Douala',
    viewport: { width: 390, height: 844 },
    permissions: ['geolocation'],
    geolocation: { latitude: 4.05, longitude: 9.7, accuracy: 12 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm --filter @cecaw/web exec next dev --port 3100',
      cwd: root,
      url: 'http://localhost:3100/login',
      timeout: 120000,
      reuseExistingServer: false,
      env: { PUBLIC_API_URL: 'http://localhost:4100', CECAW_NEXT_DIST_DIR: '.next-field-tests' },
    },

    {
      command: 'pnpm --filter @cecaw/api exec tsx src/server.ts',
      cwd: root,
      url: 'http://localhost:4100/api/v1/health',
      timeout: 60000,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        API_PORT: '4100',
        WEB_ORIGIN: 'http://localhost:3100',
        MOBILE_ORIGIN: 'http://localhost:3101',
        LOG_LEVEL: 'warn',
        LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
      },
    },
    {
      command:
        'pnpm --filter @cecaw/mobile build && pnpm --filter @cecaw/mobile exec vite preview --port 3101 --strictPort',
      cwd: root,
      url: 'http://localhost:3101/login',
      timeout: 120000,
      reuseExistingServer: false,
      env: { PUBLIC_API_URL: 'http://localhost:4100' },
    },
  ],
});
