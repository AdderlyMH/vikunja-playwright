// F-015 (UI behaviour, needs a browser): every task save in the 2.8.0 task view sends the whole task
// from the app's in-memory copy. A save sent after the previous save's response has arrived, but
// before the app has processed it, sends the old title and undoes the rename.
//
// The race is made deterministic: the description is typed first, and the page's fetch is wrapped
// so that Save is clicked the moment the rename's PATCH response resolves, before the app's own
// code for that response runs. Uses the locally installed Playwright Chromium.
import { chromium } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, get, newUser, result, unique } from './lib.ts';

const OLD_TITLE = unique('old-title');
const NEW_TITLE = unique('new-title');
const DESCRIPTION = 'Typed before the rename';

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: OLD_TITLE,
  description: '',
});

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL: env.baseUrl });
  await context.addInitScript((token) => {
    localStorage.setItem('token', token);
  }, user.token);
  const page = await context.newPage();

  const bodies: unknown[] = [];
  await page.route(/\/api\/v2\/tasks\/\d+$/, async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const ops: unknown = JSON.parse(request.postData() ?? '[]');
      const pick = (field: string): unknown =>
        Array.isArray(ops)
          ? get(
              ops.find((op: unknown) => get(op, 'path') === `/${field}`),
              'value',
            )
          : undefined;
      bodies.push({ title: pick('title'), description: pick('description') });
    }
    await route.continue();
  });

  await page.goto(`/tasks/${String(taskId)}`);
  const main = page.getByRole('main');
  const heading = main.getByRole('heading', { name: 'Title', level: 1 });
  await heading.waitFor();
  await main.getByLabel(/^Enter a description/).fill(DESCRIPTION);

  await page.evaluate(() => {
    const state = window as unknown as Record<string, unknown>;
    const original = window.fetch.bind(window);
    state['reproArmed'] = true;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase();
      const response = await original(input, init);
      if (method === 'PATCH' && state['reproArmed'] === true) {
        state['reproArmed'] = false;
        const save = [...document.querySelectorAll('main button')].find(
          (button) => button.textContent.trim() === 'Save',
        );
        if (save instanceof HTMLElement) save.click();
      }
      return response;
    };
  });

  await heading.fill(NEW_TITLE);
  await heading.press('Enter');
  const deadline = Date.now() + 10_000;
  while (bodies.length < 2 && Date.now() < deadline) await page.waitForTimeout(50);
  await page.waitForTimeout(500);

  console.log(`PATCH bodies (title, description), in order: ${JSON.stringify(bodies)}`);
  const read = await fetch(`${env.apiV2Url}/tasks/${String(taskId)}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  const stored: unknown = await read.json();
  console.log(
    `> GET /api/v2/tasks/${String(taskId)} → title=${JSON.stringify(get(stored, 'title'))} description=${JSON.stringify(get(stored, 'description'))}`,
  );

  result(
    'F-015',
    bodies.length === 2 &&
      get(bodies[1], 'title') === OLD_TITLE &&
      get(stored, 'title') === OLD_TITLE &&
      get(stored, 'description') === `<p>${DESCRIPTION}</p>`,
    `second PATCH title=${JSON.stringify(get(bodies[1], 'title'))}; stored title=${JSON.stringify(get(stored, 'title'))} (renamed to ${NEW_TITLE})`,
  );
} finally {
  await browser.close();
}
