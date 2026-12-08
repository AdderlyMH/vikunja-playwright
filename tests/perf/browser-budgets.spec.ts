import type { ApiClient } from '../../src/api/index.ts';
import { buildProject, buildTask } from '../../src/data/builders.ts';
import { uniqueName } from '../../src/data/unique.ts';
import { expect, test } from '../../src/fixtures/index.ts';
import {
  armEnterToText,
  installLoadObservers,
  logApiRequests,
  readLoadMetrics,
  type LoadMetrics,
  type LoadObserverOptions,
} from '../../src/perf/browser.ts';
import {
  ADD_TASK_SOURCE,
  PAGE_SOURCES,
  RENDER_FLOOR,
  budgetFor,
  type BudgetSource,
} from '../../src/perf/budgets.ts';
import {
  expectWithinBudget,
  recordMetric,
  recordRequests,
  summarize,
} from '../../src/perf/index.ts';
import { API_ROUTES, LoginPage, ProjectTasksPage, TaskDetail } from '../../src/ui/index.ts';
import type { BrowserContext, Page } from '@playwright/test';

// Real backend. Every load is a new browser context (cold cache, service workers blocked), metrics
// are read inside the page (Navigation/Resource Timing, PerformanceObserver; src/perf/browser.ts).
// One test at a time (project `perf`, workers 1). Budgets: src/perf/budgets.ts.
const LOADS = 10;
const VIEW_TASKS_PATH = String.raw`^/api/v2/projects/\d+/views/\d+/tasks$`;
const TASK_PATH = String.raw`^/api/v2/tasks/\d+$`;

type Metric = keyof LoadMetrics;

/**
 * Opens `LOADS` cold pages, each in its own context, and returns the metrics of each load. With
 * `requests`, every request matching `requests.path` (any method) is logged per load into
 * `requests.loads` (`logApiRequests`), read when the metrics are.
 */
async function coldLoads(
  newContext: () => Promise<BrowserContext>,
  observe: LoadObserverOptions,
  open: (page: Page) => Promise<void>,
  requests?: { path: string; loads: string[][] },
): Promise<LoadMetrics[]> {
  const rows: LoadMetrics[] = [];
  for (let i = 0; i < LOADS; i++) {
    const context = await newContext();
    await installLoadObservers(context, observe);
    const page = await context.newPage();
    const readRequests = requests === undefined ? null : logApiRequests(page, requests.path);
    await open(page);
    rows.push(await readLoadMetrics(page));
    if (readRequests !== null) requests?.loads.push(readRequests());
    await context.close();
  }
  return rows;
}

/** Asserts the budgeted metrics and attaches the others as "recorded, not asserted". */
async function check(
  page: string,
  rows: LoadMetrics[],
  sources: Partial<Record<Metric, BudgetSource>>,
  recordedOnly: Metric[],
): Promise<void> {
  const units: Record<Metric, string> = {
    dcl: 'ms',
    load: 'ms',
    lcp: 'ms',
    cls: 'score',
    bytes: 'bytes',
    requests: 'requests',
    firstRender: 'ms',
    apiToRender: 'ms',
    apiResponses: 'responses',
  };
  for (const metric of recordedOnly) {
    await recordMetric(
      summarize(rows.map((row) => row[metric])),
      `${page} ${metric}`,
      units[metric],
    );
  }
  // Collect every failure first, so one run reports all metrics over budget.
  const failures: string[] = [];
  for (const [metric, source] of Object.entries(sources) as [Metric, BudgetSource][]) {
    const measured = summarize(rows.map((row) => row[metric]));
    try {
      await expectWithinBudget(measured, budgetFor(source), `${page} ${metric}`, units[metric]);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  expect(failures, `${page}: metrics over budget`).toEqual([]);
}

async function seedTasks(
  api: ApiClient,
  count: number,
): Promise<{ projectId: number; last: string }> {
  const project = (await api.projects.create(buildProject())).data();
  let last = '';
  for (let i = 0; i < count; i++) {
    last = `Order the catering ${uniqueName('t')}`;
    (await api.tasks.create(project.id, buildTask({ title: last }))).data();
  }
  return { projectId: project.id, last };
}

test.describe('Browser load budgets', () => {
  test.describe.configure({ timeout: 180_000 });

  test('Login page, 10 cold loads', async ({ coldContext }) => {
    const rows = await coldLoads(
      () => coldContext(),
      { renderText: 'Stay logged in', apiPath: '' },
      async (page) => {
        const login = new LoginPage(page);
        await login.goto();
        await expect(login.submit).toBeVisible();
      },
    );
    // CLS is 0 to 0.001 here (p95/median 1.7 at near zero): recorded, not asserted.
    await check('login', rows, PAGE_SOURCES.login, ['cls', 'firstRender']);
  });

  for (const [count, sources] of [
    [3, PAGE_SOURCES.list3],
    [50, PAGE_SOURCES.list50],
  ] as const) {
    test(`List view with ${String(count)} tasks, 10 cold loads`, async ({
      isolatedSession,
      coldContext,
    }) => {
      // [API seed] A fresh user with a project of `count` tasks.
      const { api, token } = await isolatedSession({ jwt: 'valid' });
      const { projectId, last } = await seedTasks(api, count);
      const rows = await coldLoads(
        () => coldContext(token),
        { renderText: last, apiPath: VIEW_TASKS_PATH },
        async (page) => {
          const tasksPage = new ProjectTasksPage(page);
          await tasksPage.goto(projectId);
          await expect(tasksPage.task(last)).toBeVisible();
        },
      );
      await check(`list${String(count)}`, rows, sources, ['firstRender', 'apiResponses']);
    });
  }

  test('Task detail, 10 cold loads', async ({ isolatedSession, coldContext }) => {
    // [API seed] A fresh user with a task that has a description, a priority and a due date.
    const { api, token } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject())).data();
    const task = (
      await api.tasks.create(
        project.id,
        buildTask({
          title: `Prepare the talk ${uniqueName('t')}`,
          description: '<p>Bring the slides.</p>',
          priority: 3,
          due_date: '2027-02-15T12:00:00Z',
        }),
      )
    ).data();
    // First render = the task title (h1), as measured for the budget. The description appears
    // about 200 ms later: its editor chunk (TipTap, 108 KB) loads only after the task response.
    // Each load's requests to the task (any method) are recorded: on CI some loads had a second
    // matching entry, not reproduced locally (CLAUDE.md "Performance tests", known anomaly).
    const requests = { path: TASK_PATH, loads: [] as string[][] };
    const rows = await coldLoads(
      () => coldContext(token),
      { renderText: task.title, apiPath: TASK_PATH },
      async (page) => {
        const detail = new TaskDetail(page);
        await detail.goto(task.id);
        await expect(detail.description).toHaveText('Bring the slides.');
      },
      requests,
    );
    await recordRequests('detail apiRequests', requests.loads);
    await check('detail', rows, PAGE_SOURCES.detail, ['firstRender', 'apiResponses']);
  });

  test('Enter in "Add a task…" to the new task shown, 10 fresh pages', async ({
    isolatedSession,
    coldContext,
  }) => {
    // [API seed] A fresh user with a project of 3 tasks.
    const { api, token } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedTasks(api, 3);
    const samples: number[] = [];
    for (let i = 0; i < LOADS; i++) {
      const context = await coldContext(token);
      const page = await context.newPage();
      const tasksPage = new ProjectTasksPage(page);
      await tasksPage.goto(projectId);
      await expect(tasksPage.task(last)).toBeVisible();
      const title = `Call the caterer ${uniqueName('t')}`;
      // [UI] Timed in the page: Enter keydown → the first node with the new title added.
      const elapsed = await armEnterToText(page, title);
      await tasksPage.addTask(title);
      await expect(tasksPage.task(title)).toBeVisible();
      samples.push(await elapsed());
      await context.close();
    }
    await expectWithinBudget(summarize(samples), budgetFor(ADD_TASK_SOURCE), 'add task');
  });

  test('Sanity: a 1 s slower task list shows in the measurement', async ({ isolatedSession }) => {
    // The one mock in tests/perf/: it proves the metrics react to a slow API. The task list request
    // is held 1 s at page.route, then sent to the real backend.
    const { page, api, mocks } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedTasks(api, 3);
    await installLoadObservers(page.context(), { renderText: last, apiPath: VIEW_TASKS_PATH });
    const delayed = await mocks.delay(API_ROUTES.viewTasks, 1000);
    const tasksPage = new ProjectTasksPage(page);
    await tasksPage.goto(projectId);
    await expect(tasksPage.task(last)).toBeVisible();
    const metrics = await readLoadMetrics(page);
    await recordMetric(summarize([metrics.firstRender]), 'sanity firstRender (1 s delay)');

    // Navigation → first task includes the delay; response → first task does not.
    expect(delayed.calls()).toBeGreaterThanOrEqual(1);
    expect(metrics.firstRender).toBeGreaterThanOrEqual(1000);
    expect(metrics.apiToRender).toBeLessThan(RENDER_FLOOR.p95);
  });
});
