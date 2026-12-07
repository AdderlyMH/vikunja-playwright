import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';
import { storageStatePath } from './src/ui/auth-state.ts';

// Browser projects: the date picker names days in the locale ("December 20, 2026") and stores a
// picked date in the browser's local time, so both are pinned.
const browserUse = { ...devices['Desktop Chrome'], locale: 'en-US', timezoneId: 'UTC' };

// testIdAttribute is deliberately unset. Vikunja's production build probably strips
// data-cy (see CLAUDE.md "Known unknowns"). Use roles, labels and ids.
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.isCI,
  // CI: ubuntu-latest has 4 vCPUs, but every worker shares one Vikunja and one Postgres container
  // on the same runner, and Chromium needs CPU too. 2 workers keep the stack from becoming the
  // bottleneck (slow saves look like flaky UI waits). Locally Playwright picks half the cores.
  // A spread, not `workers: undefined`, which exactOptionalPropertyTypes rejects.
  ...(env.isCI ? { workers: 2 } : {}),
  retries: env.isCI ? 2 : 0,
  // On CI a test that only passes on retry fails the run; its first-retry trace is in the artifact.
  failOnFlakyTests: env.isCI,
  reporter: env.isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  globalSetup: './src/setup/global-setup.ts',
  use: {
    baseURL: env.baseUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // API only: APIRequestContext, no browser. The baseURL needs its trailing slash so relative
    // paths keep the /api/v2 prefix.
    {
      name: 'api',
      testMatch: 'api/**/*.spec.ts',
      use: { baseURL: env.apiV2BaseUrl },
    },
    // Registers the UI users once per run and writes .auth/ (see src/ui/auth-state.ts).
    {
      name: 'setup',
      testMatch: 'setup/**/*.setup.ts',
      use: browserUse,
    },
    {
      name: 'chromium',
      testIgnore: ['api/**', 'setup/**'],
      dependencies: ['setup'],
      use: { ...browserUse, storageState: storageStatePath('owner') },
    },
  ],
});
