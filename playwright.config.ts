import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';

// testIdAttribute is deliberately unset. Vikunja's production build probably strips
// data-cy (see CLAUDE.md "Known unknowns"). Use roles, labels and ids.
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.isCI,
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
    {
      name: 'chromium',
      testIgnore: 'api/**',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
