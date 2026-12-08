// F-030 (UI accessibility, needs a browser): while the List view loads its tasks, the only sign is
// a CSS spinner (class `loader-container is-loading`, added about 250 ms after the request starts).
// Nothing is exposed to assistive technology: no aria-busy, no progressbar, no status text.
//
// The task request is held with page.route before it reaches the backend (no sleep), inspected,
// then released.
import { chromium, type Route } from '@playwright/test';
import { newUser, result } from './lib.ts';
import { openPage, seedThreeTasks } from './lib-browser.ts';

const VIEW_TASKS = /^\/api\/v2\/projects\/\d+\/views\/\d+\/tasks$/;
const user = await newUser('a11y');
const { projectId, last } = await seedThreeTasks(user.token);
const browser = await chromium.launch();
let reproduced: boolean;
try {
  const page = await openPage(browser, user);
  const held: Route[] = [];
  let arrived: () => void = () => undefined;
  const firstArrival = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route(
    (url) => VIEW_TASKS.test(url.pathname),
    async (route) => {
      if (held.length > 0) {
        await route.fallback();
        return;
      }
      held.push(route);
      arrived();
    },
  );
  await page.goto(`/projects/${String(projectId)}`);
  await firstArrival;
  const main = page.getByRole('main');
  await main.locator('.loader-container.is-loading').waitFor();
  const busy = await page.locator('[aria-busy="true"]').count();
  const progressbars = await page.getByRole('progressbar').count();
  const statusTexts = await page.getByRole('status').filter({ hasText: /\S/ }).allInnerTexts();
  const alerts = await page.getByRole('alert').count();
  console.log('while the task request is held (spinner shown):');
  console.log(`  [aria-busy="true"] elements: ${String(busy)}`);
  console.log(`  role=progressbar: ${String(progressbars)}`);
  console.log(`  role=status with text: ${JSON.stringify(statusTexts)}`);
  console.log(`  role=alert: ${String(alerts)}`);
  console.log(`  main's accessibility tree:\n${await main.ariaSnapshot()}`);
  await Promise.all(held.map((route) => route.fallback()));
  await main.getByRole('link', { name: last, exact: true }).waitFor();
  console.log('released: the tasks are shown');
  reproduced = busy === 0 && progressbars === 0 && statusTexts.length === 0 && alerts === 0;
} finally {
  await browser.close();
}
result('F-030', reproduced, 'the List loading state exposes no aria-busy, progressbar or status');
