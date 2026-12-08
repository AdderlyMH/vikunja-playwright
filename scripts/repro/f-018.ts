// F-018 candidate (UI behaviour, needs a browser): the connection drops while a title save is in
// flight. Does the app lose the edit silently (no error toast, stored title unchanged)?
//
// Forced with page.route and context.setOffline: the PATCH is held at the route (it never reaches the
// server), the context goes offline, and the held request is aborted with a network error code. Then
// the context goes back online. Service workers are blocked, as in the test config.
//
// Usage: node scripts/repro/f-018.ts [rounds=10]. Runs every round once per abort code.
import { chromium, type Route } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, get, newUser, result, unique } from './lib.ts';

const rounds = Number(process.argv[2] ?? '10');
const CODES = ['internetdisconnected', 'connectionreset'] as const;
const TASK_PATCH = /\/api\/v2\/tasks\/\d+$/;

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });

async function storedTitle(id: number): Promise<unknown> {
  const read = await fetch(`${env.apiV2Url}/tasks/${String(id)}`, {
    headers: { Authorization: `Bearer ${user.token}` },
  });
  return get(await read.json(), 'title');
}

interface Outcome {
  code: string;
  errorToasts: number;
  headingAfter: string;
  stored: unknown;
  patchesAfterReconnect: number;
  silentLoss: boolean;
}

const browser = await chromium.launch();
const outcomes: Outcome[] = [];
try {
  for (const code of CODES) {
    for (let round = 1; round <= rounds; round++) {
      const oldTitle = unique('old');
      const newTitle = unique('in-flight');
      const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
        title: oldTitle,
      });
      const context = await browser.newContext({ baseURL: env.baseUrl, serviceWorkers: 'block' });
      await context.addInitScript((token) => {
        localStorage.setItem('token', token);
        // Count error toasts added anywhere, even short-lived ones.
        const state = window as unknown as { reproErrors: number };
        state.reproErrors = 0;
        new MutationObserver((records) => {
          for (const record of records)
            for (const node of record.addedNodes)
              if (
                node instanceof HTMLElement &&
                node.className.includes('vue-notification-wrapper') &&
                node.innerText.includes('Error')
              )
                state.reproErrors++;
        }).observe(document, { childList: true, subtree: true });
      }, user.token);
      const page = await context.newPage();
      const main = page.getByRole('main');
      const heading = main.getByRole('heading', { name: 'Title', level: 1 });
      await page.goto(`/tasks/${String(taskId)}`);
      await heading.waitFor();
      await page.waitForFunction((title) => document.title === `${title} | Vikunja`, oldTitle);

      let held: Route | undefined;
      let patches = 0;
      const arrived = new Promise<void>((resolve) => {
        void page.route(TASK_PATCH, async (route) => {
          if (route.request().method() !== 'PATCH') return route.fallback();
          patches++;
          if (held === undefined) {
            held = route;
            resolve();
            return;
          }
          return route.fallback();
        });
      });
      await heading.fill(newTitle);
      await heading.press('Enter');
      await arrived;
      await context.setOffline(true);
      await page.getByRole('heading', { name: 'You are offline.' }).waitFor();
      const failed = page.waitForEvent('requestfailed');
      await held?.abort(code);
      await failed;
      const patchesBefore = patches;
      await context.setOffline(false);
      await heading.waitFor();
      // Let any retry or late toast happen before reading the result.
      await page.waitForTimeout(2000);
      const errorToasts = await page.evaluate(
        () => (window as unknown as { reproErrors: number }).reproErrors,
      );
      const headingAfter = (await heading.innerText()).trim();
      const stored = await storedTitle(taskId);
      const outcome: Outcome = {
        code,
        errorToasts,
        headingAfter:
          headingAfter === oldTitle ? 'old' : headingAfter === newTitle ? 'new' : headingAfter,
        stored: stored === oldTitle ? 'old' : stored === newTitle ? 'new' : stored,
        patchesAfterReconnect: patches - patchesBefore,
        silentLoss: errorToasts === 0 && stored === oldTitle,
      };
      outcomes.push(outcome);
      console.log(`${code} round ${String(round)}: ${JSON.stringify(outcome)}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}

for (const code of CODES) {
  const mine = outcomes.filter((outcome) => outcome.code === code);
  const losses = mine.filter((outcome) => outcome.silentLoss).length;
  const headings = mine.map((outcome) => outcome.headingAfter).join(',');
  console.log(
    `${code}: silent loss in ${String(losses)}/${String(mine.length)} (heading after reconnect: ${headings})`,
  );
}
const total = outcomes.filter((outcome) => outcome.silentLoss).length;
result(
  'F-018',
  total >= Math.ceil(outcomes.length * 0.8),
  `silent loss (no error toast, stored title unchanged) in ${String(total)}/${String(outcomes.length)} rounds`,
);
