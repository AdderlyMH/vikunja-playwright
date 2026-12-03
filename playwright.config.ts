import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';

// testIdAttribute is deliberately unset. Vikunja's production build probably strips
// data-cy (see CLAUDE.md "Known unknowns"). Use roles, labels and ids.
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.isCI,
  retries: env.isCI ? 2 : 0,
  reporter: env.isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  globalSetup: './src/setup/global-setup.ts',
  use: {
    baseURL: env.baseUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
