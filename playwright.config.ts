import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:4330' },
  webServer: { command: 'npm run preview:ds', url: 'http://localhost:4330', reuseExistingServer: true },
});
