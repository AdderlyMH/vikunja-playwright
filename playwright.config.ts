import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';
import type { UiAuthOptions } from './src/fixtures/index.ts';

// Browser projects: the date picker names days in the locale ("December 20, 2026") and stores a
// picked date in the browser's local time, so both are pinned.
//
// Service workers are blocked. With the app's Workbox worker (sw.js) in control, a task PATCH bypassed
// page.route in 5 of 67 probe runs (no page or context event saw it, and the real save went through);
// with workers blocked, 0 of 40 (2026-12-07). Playwright's routing docs recommend blocking them when
// intercepting requests. It also protects untilSaved(): its page.waitForResponse would never see such a
// request and would hang until the timeout. The worker only caches static assets, so the app behaves
// the same without it. Side effect: the app logs "Error during service worker registration: TypeError
// …" on every load; any future console assertion must ignore that message.
const browserUse = {
  ...devices['Desktop Chrome'],
  locale: 'en-US',
  timezoneId: 'UTC',
  serviceWorkers: 'block',
} as const;

// Reports of the visual run (inside the container, scripts/visual-docker.mjs) go to their own
// folders, so CI can upload them separately and a host run never mixes with them.
const VISUAL_REPORT = 'playwright-report/visual';

// testIdAttribute is deliberately unset. Vikunja's production build probably strips
// data-cy (see CLAUDE.md "Known unknowns"). Use roles, labels and ids.
export default defineConfig<UiAuthOptions>({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: env.isCI,
  // CI: ubuntu-latest has 4 vCPUs, but every worker shares one Vikunja and one Postgres container
  // on the same runner, and Chromium needs CPU too. 2 workers keep the stack from becoming the
  // bottleneck (slow saves look like flaky UI waits). Locally Playwright picks half the cores.
  // A spread, not `workers: undefined`, which exactOptionalPropertyTypes rejects.
  ...(env.isCI ? { workers: 2 } : {}),
  retries: env.isCI ? 2 : 0,
  // On CI a test that only passes on retry fails the run; the failed first attempt's trace is kept
  // in the artifact (trace: 'retain-on-first-failure'; retries are not traced).
  failOnFlakyTests: env.isCI,
  reporter: env.visualInDocker
    ? [env.isCI ? ['github'] : ['list'], ['html', { open: 'never', outputFolder: VISUAL_REPORT }]]
    : env.isCI
      ? [['github'], ['html', { open: 'never' }]]
      : [['list']],
  globalSetup: './src/setup/global-setup.ts',
  use: {
    baseURL: env.baseUrl,
    trace: 'retain-on-first-failure',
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
    // UI against the real backend. uiAuth 'owner': every test's page gets a fresh API login of this
    // worker's owner (its own JWT and refresh cookie; src/fixtures/index.ts). No setup project and no
    // storage state on disk: a shared single-use refresh cookie sent every context after the first to
    // /login once its JWT expired (Known unknown 12).
    {
      name: 'chromium',
      testIgnore: ['api/**', 'ui/mocked/**', 'visual/**', 'perf/**'],
      use: { ...browserUse, uiAuth: 'owner' },
    },
    // Real frontend, API responses altered with page.route (src/ui/mocks.ts). Tagged @mocked.
    {
      name: 'mocked',
      testMatch: 'ui/mocked/**/*.spec.ts',
      use: { ...browserUse, uiAuth: 'owner' },
    },
    // Performance budgets against the real backend (src/perf, CLAUDE.md "Performance tests"). Serial
    // (one worker, no parallel tests) so tests do not compete for CPU, and no retries, also on CI: a
    // retry would hide slowness. Not part of `npm test`; run with `npm run test:perf`. uiAuth
    // stays 'none': users come from the API fixtures, browsers from coldContext/isolatedSession.
    {
      name: 'perf',
      testMatch: 'perf/**/*.spec.ts',
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: { ...browserUse },
    },
    // Screenshot comparison, only inside the pinned Playwright image (scripts/visual-docker.mjs,
    // CLAUDE.md "Visual tests"). Not part of `npm test` (its --project list leaves it out); run on
    // the host, its tests fail at once (visualTest's guard) and write nothing. uiAuth
    // stays 'none': every test logs in as a fresh user (isolatedSession) or is logged out.
    {
      name: 'visual',
      testMatch: 'visual/**/*.spec.ts',
      outputDir: 'test-results/visual',
      // No {platform}/{projectName} suffix: there is exactly one renderer, the container.
      snapshotPathTemplate: '{testDir}/visual/__screenshots__/{testFileName}/{arg}{ext}',
      use: {
        ...browserUse,
        // Deterministic rasterization: without these, rounded corners differed by 1 colour unit
        // in 1-4 pixels in 22 of 60 screenshots under 4 parallel workers; with them 0 of 180
        // (3 × --repeat-each=10 --workers=4 in the container, 2026-12-07).
        launchOptions: { args: ['--num-raster-threads=1', '--disable-partial-raster'] },
      },
      expect: {
        toHaveScreenshot: {
          animations: 'disabled',
          caret: 'hide',
          scale: 'css',
          // Zero tolerance: with the raster flags and untilAnimationsSettled() every render was
          // byte-identical (probe and repeat runs, 2026-12-07). Never raise it to hide a change.
          maxDiffPixels: 0,
          threshold: 0,
        },
      },
    },
  ],
});
