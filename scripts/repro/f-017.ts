// F-017 (UI behaviour, needs a browser): when the List view's task request fails (500, or 401 with
// a rejected refresh), the 2.8.0 frontend shows the empty state "This project is currently empty."
// next to an error toast, for a project that has tasks.
//
// Forced with page.route: the view's task list (GET /api/v2/projects/{id}/views/{view}/tasks) is
// answered with the API's real 500 body (F-009) or its real 401 body (F-001); in the 401 case the
// refresh is answered with the real 401 for a spent cookie. A natural 500 could not be produced on
// the Postgres test stack. Service workers are blocked, as in the test config.
import { chromium } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, newUser, result, unique } from './lib.ts';

const VIEW_TASKS = /\/api\/v2\/projects\/\d+\/views\/\d+\/tasks$/;
const TOKEN_REFRESH = /\/api\/v2\/user\/token\/refresh$/;
const SERVER_ERROR = {
  status: 500,
  contentType: 'application/problem+json',
  body: JSON.stringify({
    title: 'Internal Server Error',
    status: 500,
    detail: 'unexpected error occurred',
  }),
};
const LEGACY_401 = {
  status: 401,
  contentType: 'application/json',
  body: JSON.stringify({
    code: 11,
    message: 'missing, malformed, expired or otherwise invalid token provided',
  }),
};
const REFRESH_REJECTED = {
  status: 401,
  contentType: 'application/problem+json',
  body: JSON.stringify({
    title: 'Unauthorized',
    status: 401,
    detail: 'Invalid or expired refresh token.',
    code: 16002,
  }),
};

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
for (const title of [unique('task'), unique('task')]) {
  await createId(`/projects/${String(projectId)}/tasks`, user.token, { title });
}
console.log(`project ${String(projectId)} has 2 tasks (created through the API)`);

const browser = await chromium.launch();
const shown: Record<string, boolean> = {};
try {
  for (const variant of ['500', '401'] as const) {
    const context = await browser.newContext({ baseURL: env.baseUrl, serviceWorkers: 'block' });
    await context.addInitScript((token) => {
      localStorage.setItem('token', token);
    }, user.token);
    const page = await context.newPage();
    let listCalls = 0;
    await page.route(
      (url) => VIEW_TASKS.test(url.pathname),
      async (route) => {
        listCalls++;
        await route.fulfill(variant === '500' ? SERVER_ERROR : LEGACY_401);
      },
    );
    if (variant === '401')
      await page.route(TOKEN_REFRESH, (route) => route.fulfill(REFRESH_REJECTED));
    await page.goto(`/projects/${String(projectId)}`);
    const empty = page.getByRole('main').getByText('This project is currently empty.');
    await empty.waitFor({ timeout: 10_000 }).catch(() => undefined);
    shown[variant] = await empty.isVisible();
    const toast = (
      await page
        .getByRole('status')
        .filter({ hasText: 'Error' })
        .innerText()
        .catch(() => '(none)')
    )
      .replace(/\s+/g, ' ')
      .trim();
    const links = await page
      .getByRole('main')
      .getByRole('link')
      .filter({ hasText: 'task-' })
      .count();
    console.log(
      `list ${variant}: empty state shown=${String(shown[variant])}, task links=${String(links)}, list calls=${String(listCalls)}, toast="${toast}"`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}

result(
  'F-017',
  shown['500'] === true && shown['401'] === true,
  `"This project is currently empty." shown for a project with 2 tasks: after a 500 ${String(shown['500'])}, after a 401 ${String(shown['401'])}`,
);
