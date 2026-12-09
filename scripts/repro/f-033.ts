// F-033 (UI behaviour, needs a browser): a task added in the List view while the view's first task
// request is still in flight is never shown. When that request's answer (which predates the create)
// arrives, the List shows it, e.g. "This project is currently empty.", although the create returned
// 201 and the task is stored. A reload shows the task.
//
// The order is made deterministic: the List's first GET .../views/{view}/tasks is sent to the backend
// at once (route.fetch(), so its answer reflects the empty project), the task is added, and the held
// answer is delivered unchanged only after the create's 201. Uses the locally installed Chromium.
import { chromium, type APIResponse, type Route } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { get, newUser, createId, result, unique } from './lib.ts';
import { openPage } from './lib-browser.ts';

const VIEW_TASKS = /^\/api\/v2\/projects\/\d+\/views\/\d+\/tasks$/;
const BULK_CREATE = /^\/api\/v2\/projects\/\d+\/tasks\/bulk$/;
const TITLE = unique('added-during-load');

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });

const browser = await chromium.launch();
try {
  const page = await openPage(browser, user);

  // An object, so TypeScript does not narrow `held` to null across the route handler's assignment.
  const state: { held: { route: Route; response: APIResponse } | null; released: boolean } = {
    held: null,
    released: false,
  };
  await page.route(
    (url) => VIEW_TASKS.test(url.pathname),
    async (route) => {
      if (state.released || state.held !== null || route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      state.held = { route, response };
      const body: unknown = await response.json();
      console.log(
        `held GET ${new URL(route.request().url()).pathname} → ${String(response.status())}, items=${JSON.stringify(get(body, 'items'))}`,
      );
    },
  );

  await page.goto(`/projects/${String(projectId)}`);
  const main = page.getByRole('main');
  const deadline = Date.now() + 10_000;
  while (state.held === null && Date.now() < deadline) await page.waitForTimeout(50);

  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && BULK_CREATE.test(new URL(response.url()).pathname),
  );
  const input = main.getByRole('textbox', { name: 'Add a task…' });
  await input.fill(TITLE);
  await input.press('Enter');
  console.log(`POST .../tasks/bulk → ${String((await created).status())}`);

  const pending = state.held;
  if (pending === null) throw new Error('the first task request never arrived');
  state.released = true;
  await pending.route.fulfill({ response: pending.response });
  console.log('delivered the held (older) task list');
  await page.waitForTimeout(3000);

  const link = main.getByRole('link', { name: TITLE, exact: true });
  const shownAfterStale = await link.isVisible();
  const emptyShown = await main.getByText('This project is currently empty.').isVisible();
  console.log(
    `after 3 s: task shown=${String(shownAfterStale)}, empty state shown=${String(emptyShown)}`,
  );

  const read = await fetch(`${env.apiV2Url}/projects/${String(projectId)}/tasks`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const stored: unknown = await read.json();
  const titles = ((get(stored, 'items') ?? []) as unknown[]).map((task) => get(task, 'title'));
  console.log(
    `> GET /api/v2/projects/${String(projectId)}/tasks → titles=${JSON.stringify(titles)}`,
  );

  await page.reload();
  const shownAfterReload = await link
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  console.log(`after reload: task shown=${String(shownAfterReload)}`);

  result(
    'F-033',
    !shownAfterStale && emptyShown && titles.includes(TITLE) && shownAfterReload,
    `stored=${String(titles.includes(TITLE))}, shown after the older list=${String(shownAfterStale)}, shown after reload=${String(shownAfterReload)}`,
  );
} finally {
  await browser.close();
}
