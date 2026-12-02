import { defineConfig, devices } from '@playwright/test';

import { assertSafeE2eEnv, buildE2eEnv, E2E_BASE_URL, FAKE_RESEND_URL } from './e2e/support/env';

// Runs before any server starts, so a leaking or non-local env stops the run up front.
// The config's own folder, not cwd: Playwright starts the servers there, so Next and Prisma read its `.env*`.
const env = buildE2eEnv(process.env);
assertSafeE2eEnv(__dirname, env);

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E_BASE_URL,
    locale: 'pl-PL',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a server already on these ports: it could be running with real env.
  webServer: [
    {
      command: 'node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON e2e/fake-resend/main.ts',
      url: `${FAKE_RESEND_URL}/health`,
      reuseExistingServer: false,
    },
    {
      command: 'npx prisma migrate deploy && npx next build && npx next start -H 127.0.0.1 -p 3100',
      url: E2E_BASE_URL,
      env,
      timeout: 300_000,
      reuseExistingServer: false,
      stdout: 'pipe',
    },
  ],
});
