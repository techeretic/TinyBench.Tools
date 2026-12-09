import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the production build served by `astro preview`.
// Locally: `npm run build && npm test`. CI runs them before deploying.
const PORT = 4331;
// TB_BASE_URL tests a running copy instead, e.g. the Docker image (TOOL-153).
const EXTERNAL = process.env.TB_BASE_URL;

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: EXTERNAL ?? `http://localhost:${PORT}`, colorScheme: 'light', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // Large test files for tests/top10 (TOOL-145), made once into tests/.fixtures/.
  globalSetup: './tests/top10/fixtures.ts',
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1000 } } },
    // The top 10 tools in other browsers and on phones (TOOL-145). Not part of `npm test`, which
    // deploys run; `npm run test:browsers` runs them, and CI does so nightly (browsers.yml).
    { name: 'firefox', testMatch: /top10\/.*\.spec\.ts/, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 1000 } } },
    { name: 'webkit', testMatch: /top10\/.*\.spec\.ts/, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 1000 } } },
    { name: 'iphone', testMatch: /top10\/.*\.spec\.ts/, use: { ...devices['iPhone 15'] } },
    { name: 'android', testMatch: /top10\/.*\.spec\.ts/, use: { ...devices['Pixel 7'] } },
  ],
  webServer: EXTERNAL ? undefined : {
    command: `npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
