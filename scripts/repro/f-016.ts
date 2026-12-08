// F-016 (UI behaviour, needs a browser): when a task save fails, the 2.8.0 task view keeps the
// rejected title in its heading, while document.title and the stored task keep the old one; the next
// save of another field sends the old title. The error toast is raised twice for a failed rename
// ("×2") but once for a failed create or toggle-done.
//
// The failures are forced with page.route (a natural 500 could not be produced on the Postgres test
// stack): the PATCH or bulk POST is answered with the API's real 500 body (F-009). Service workers are
// blocked, as in the test config, so the route always sees the request. Uses the local Playwright
// Chromium.
import { chromium, type Page } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, get, newUser, result, unique } from './lib.ts';

const SERVER_ERROR = {
  status: 500,
  contentType: 'application/problem+json',
  body: JSON.stringify({
    title: 'Internal Server Error',
    status: 500,
    detail: 'unexpected error occurred',
  }),
};
const TASK_PATCH = /\/api\/v2\/tasks\/\d+$/;
const BULK_CREATE = /\/api\/v2\/projects\/\d+\/tasks\/bulk$/;
const OLD_TITLE = unique('old-title');
const REJECTED_TITLE = unique('rejected-title');
const TOGGLE_TITLE = unique('toggle-me');

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: OLD_TITLE,
});
await createId(`/projects/${String(projectId)}/tasks`, user.token, { title: TOGGLE_TITLE });

async function storedTask(id: number): Promise<unknown> {
  const read = await fetch(`${env.apiV2Url}/tasks/${String(id)}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  return read.json();
}

/** The global toast region's text once the error toast has shown (the ×2 counter follows at once). */
async function errorToast(page: Page): Promise<string> {
  const toast = page.getByRole('status').filter({ hasText: 'unexpected error occurred' });
  await toast.waitFor();
  await page.waitForTimeout(500);
  return (await toast.innerText()).replace(/\s+/g, ' ').trim();
}

/** Fails the next request of `method` on `path` with the 500; returns a counter. */
async function failNext(page: Page, method: string, path: RegExp): Promise<() => number> {
  let calls = 0;
  await page.route(path, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    calls++;
    return route.fulfill(SERVER_ERROR);
  });
  return () => calls;
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL: env.baseUrl, serviceWorkers: 'block' });
  await context.addInitScript((token) => {
    localStorage.setItem('token', token);
  }, user.token);
  const page = await context.newPage();
  const main = page.getByRole('main');

  // 1. Rename with the PATCH failing.
  await page.goto(`/tasks/${String(taskId)}`);
  const heading = main.getByRole('heading', { name: 'Title', level: 1 });
  await heading.waitFor();
  const patchCalls = await failNext(page, 'PATCH', TASK_PATCH);
  await heading.fill(REJECTED_TITLE);
  const failed = page.waitForResponse(
    (response) => response.request().method() === 'PATCH' && TASK_PATCH.test(response.url()),
  );
  await heading.press('Enter');
  console.log(
    `> PATCH /api/v2/tasks/${String(taskId)} (forced) → ${String((await failed).status())}`,
  );
  const renameToast = await errorToast(page);
  const headingText = (await heading.innerText()).trim();
  const tabTitle = await page.title();
  const afterFailure = get(await storedTask(taskId), 'title');
  console.log(
    `heading="${headingText}" document.title="${tabTitle}" stored title=${JSON.stringify(afterFailure)}`,
  );
  console.log(`rename toast: "${renameToast}" (PATCH calls: ${String(patchCalls())})`);

  // 2. Priority save without the mock: which title does it send?
  await page.unroute(TASK_PATCH);
  const priorityBodies: string[] = [];
  await page.route(TASK_PATCH, async (route) => {
    if (route.request().method() === 'PATCH') priorityBodies.push(route.request().postData() ?? '');
    await route.fallback();
  });
  const setPriority = main.getByRole('button', { name: 'Set Priority' });
  const priority = main.getByRole('combobox', { name: 'Priority' });
  if (!(await priority.isVisible())) await setPriority.click();
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'PATCH' && TASK_PATCH.test(response.url()),
  );
  await priority.selectOption({ label: 'High' });
  console.log(`> PATCH (priority, real) → ${String((await saved).status())}`);
  const sentTitle = /"path":"\/title","value":"([^"]*)"/.exec(priorityBodies[0] ?? '')?.[1];
  const afterPriority = await storedTask(taskId);
  console.log(
    `priority PATCH sent title=${JSON.stringify(sentTitle)}; stored title=${JSON.stringify(get(afterPriority, 'title'))} priority=${JSON.stringify(get(afterPriority, 'priority'))}`,
  );
  await page.unroute(TASK_PATCH);

  // 3. Create and toggle-done with a 500, for the toast count.
  await page.goto(`/projects/${String(projectId)}`);
  const toggleBox = main.getByRole('checkbox', { name: `Mark '${TOGGLE_TITLE}' as done` });
  await toggleBox.waitFor({ state: 'attached' });
  await failNext(page, 'POST', BULK_CREATE);
  await main.getByRole('textbox', { name: 'Add a task…' }).fill(unique('phantom'));
  await main.getByRole('textbox', { name: 'Add a task…' }).press('Enter');
  const createToast = await errorToast(page);
  console.log(`create toast: "${createToast}"`);
  await page.unroute(BULK_CREATE);
  await page.reload();
  await toggleBox.waitFor({ state: 'attached' });
  await failNext(page, 'PATCH', TASK_PATCH);
  await toggleBox.locator('xpath=..').click();
  const toggleToast = await errorToast(page);
  console.log(`toggle-done toast: "${toggleToast}"`);

  result(
    'F-016',
    headingText === REJECTED_TITLE &&
      tabTitle === `${OLD_TITLE} | Vikunja` &&
      afterFailure === OLD_TITLE &&
      sentTitle === OLD_TITLE &&
      get(afterPriority, 'title') === OLD_TITLE,
    `heading shows the rejected title, document.title and the stored task keep the old one, the next save sent the old title; toasts: rename "${renameToast}", create "${createToast}", toggle-done "${toggleToast}"`,
  );
} finally {
  await browser.close();
}
