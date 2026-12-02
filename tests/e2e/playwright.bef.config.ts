import { defineConfig } from '@playwright/test';
import base from './playwright.prospect-sync.config';
export default defineConfig({
  ...base,
  testMatch: undefined,
  projects: [
    {
      name: 'web',
      testMatch: ['web.field-map.spec.ts', 'web.bef.spec.ts', 'web.administration.spec.ts'],
      use: { baseURL: 'http://localhost:3100', viewport: { width: 1440, height: 1000 } },
    },
  ],
});
