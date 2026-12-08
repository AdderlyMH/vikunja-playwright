// F-019 (UI behaviour, needs a browser): with a dead session (the API answers 401 and every token
// refresh is rejected), the 2.8.0 frontend stays on the page, shows the raw API message in a toast,
// and never sends the user to /login.
//
// Forced with page.route: the view's task list or a task PATCH is answered with the real 401 body of
// the auth middleware (F-001), and POST /user/token/refresh with the real 401 for a spent refresh
// cookie (code 16002). The JWT in localStorage is still valid (a real login). Service workers are
// blocked, as in the test config.
import { chromium, type Page } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, newUser, result, unique } from './lib.ts';

const VIEW_TASKS = /\/api\/v2\/projects\/\d+\/views\/\d+\/tasks$/;
const TASK_PATCH = /\/api\/v2\/tasks\/\d+$/;
const TOKEN_REFRESH = /\/api\/v2\/user\/token\/refresh$/;
const MESSAGE = 'missing, malformed, expired or otherwise invalid token provided';
const LEGACY_401 = {
  status: 401,
  contentType: 'application/json',
  body: JSON.stringify({ code: 11, message: MESSAGE }),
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
const taskTitle = unique('task');
await createId(`/projects/${String(projectId)}/tasks`, user.token, { title: taskTitle });

async function settle(page: Page): Promise<{ url: string; toast: string }> {
  await page.getByRole('status').filter({ hasText: MESSAGE }).waitFor();
  // Give a redirect every chance to happen before reading the URL.
  await page.waitForTimeout(3000);
  const toast = (await page.getByRole('status').filter({ hasText: MESSAGE }).innerText())
    .replace(/\s+/g, ' ')
    .trim();
  return { url: new URL(page.url()).pathname, toast };
}

const browser = await chromium.launch();
const outcomes: { variant: string; url: string; refreshCalls: number }[] = [];
try {
  for (const variant of ['list GET', 'task PATCH'] as const) {
    const context = await browser.newContext({ baseURL: env.baseUrl, serviceWorkers: 'block' });
    await context.addInitScript((token) => {
      localStorage.setItem('token', token);
    }, user.token);
    const page = await context.newPage();
    let refreshCalls = 0;
    const rejectRefresh = () =>
      page.route(TOKEN_REFRESH, async (route) => {
        refreshCalls++;
        await route.fulfill(REFRESH_REJECTED);
      });
    if (variant === 'list GET') {
      await rejectRefresh();
      await page.route(
        (url) => VIEW_TASKS.test(url.pathname),
        (route) => route.fulfill(LEGACY_401),
      );
      await page.goto(`/projects/${String(projectId)}`);
    } else {
      await page.goto(`/projects/${String(projectId)}`);
      const box = page
        .getByRole('main')
        .getByRole('checkbox', { name: `Mark '${taskTitle}' as done` });
      await box.waitFor({ state: 'attached' });
      await rejectRefresh();
      await page.route(TASK_PATCH, (route) =>
        route.request().method() === 'PATCH' ? route.fulfill(LEGACY_401) : route.fallback(),
      );
      await box.locator('xpath=..').click();
    }
    const { url, toast } = await settle(page);
    outcomes.push({ variant, url, refreshCalls });
    console.log(
      `${variant} 401 + refresh 401: url=${url} refresh calls=${String(refreshCalls)} toast="${toast}"`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}

result(
  'F-019',
  outcomes.length === 2 && outcomes.every((outcome) => !outcome.url.startsWith('/login')),
  `dead session, no redirect to /login: ${outcomes.map((outcome) => `${outcome.variant} → ${outcome.url}`).join('; ')}`,
);
