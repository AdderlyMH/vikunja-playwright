import { buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/index.ts';
import { expectWithinBudget, measure } from '../../src/perf/index.ts';
import { API_SOURCES, budgetFor } from '../../src/perf/budgets.ts';

// Real backend, no mocks. Latency as the API client sees it (request, response, Zod parse), timed
// with performance.now() in the test: 5 warmups, then 30 serial samples. The project runs one test
// at a time (workers 1), so nothing else competes. Budgets: src/perf/budgets.ts.
const SAMPLES = 30;
const WARMUP = 5;

test.describe('API latency budgets', { tag: ['@perf'] }, () => {
  test('POST /login', async ({ anonApi, userA }) => {
    // [API] Log in as this worker's user (unauthenticated limit is raised to 1000, CLAUDE.md).
    const { username, password } = userA.credentials;
    const measured = await measure(
      SAMPLES,
      async () => (await anonApi.auth.login({ username, password })).data(),
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.login), 'POST /login');
  });

  test('GET /projects', async ({ api }) => {
    // [API seed] One project, so the list is not just the Inbox.
    (await api.projects.create(buildProject())).data();
    // [API] Status only: the unfiltered list also returns the "My Open Tasks" saved filter as a
    // project with a negative id, which the contract (id > 0) rejects (reported in Phase 5C).
    const measured = await measure(
      SAMPLES,
      async () => {
        const response = await api.projects.list();
        expect(response.status).toBe(200);
      },
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.listProjects), 'GET /projects');
  });

  test('GET /projects/{id}/tasks with 3 tasks', async ({ api }) => {
    // [API seed] A project with 3 tasks.
    const project = (await api.projects.create(buildProject())).data();
    for (let i = 0; i < 3; i++) (await api.tasks.create(project.id, buildTask())).data();
    const measured = await measure(
      SAMPLES,
      async () => {
        expect((await api.tasks.listInProject(project.id)).data().total).toBe(3);
      },
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.listTasks3), 'GET tasks (3)');
  });

  test('GET /projects/{id}/tasks with 200 tasks (page 1)', async ({ api }) => {
    // [API seed] A project with 200 tasks, created serially (about 3 s).
    test.setTimeout(60_000);
    const project = (await api.projects.create(buildProject())).data();
    for (let i = 0; i < 200; i++) (await api.tasks.create(project.id, buildTask())).data();

    // [API] Pagination as observed: 50 per page (the instance maximum), 4 pages, page 5 empty.
    const first = (await api.tasks.listInProject(project.id)).data();
    expect({
      perPage: first.per_page,
      items: first.items?.length,
      total: first.total,
      pages: first.total_pages,
    }).toEqual({ perPage: 50, items: 50, total: 200, pages: 4 });
    expect((await api.tasks.listInProject(project.id, { page: 5 })).data().items ?? []).toEqual([]);

    // [API] Page 1 costs about what a 3-task list costs: the page size is capped at 50.
    const measured = await measure(
      SAMPLES,
      async () => (await api.tasks.listInProject(project.id)).data(),
      { warmup: WARMUP },
    );
    await expectWithinBudget(
      measured,
      budgetFor(API_SOURCES.listTasks200),
      'GET tasks (200, page 1)',
    );
  });

  test('POST /projects/{id}/tasks', async ({ api }) => {
    // [API seed] A project; every sample creates one task in it.
    const project = (await api.projects.create(buildProject())).data();
    const measured = await measure(
      SAMPLES,
      async () => (await api.tasks.create(project.id, buildTask())).data(),
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.createTask), 'POST task');
  });

  test('GET /tasks/{id}', async ({ api }) => {
    // [API seed] A project with one task.
    const project = (await api.projects.create(buildProject())).data();
    const task = (await api.tasks.create(project.id, buildTask())).data();
    const measured = await measure(
      SAMPLES,
      async () => {
        expect((await api.tasks.read(task.id)).data().id).toBe(task.id);
      },
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.readTask), 'GET task');
  });

  test('PATCH /tasks/{id}', async ({ api }) => {
    // [API seed] A project with one task; samples alternate its priority, so every PATCH changes it.
    const project = (await api.projects.create(buildProject())).data();
    const task = (await api.tasks.create(project.id, buildTask())).data();
    let sample = 0;
    const measured = await measure(
      SAMPLES,
      async () => {
        const priority = sample++ % 2 === 0 ? 1 : 2;
        expect((await api.tasks.patch(task.id, { priority })).data().priority).toBe(priority);
      },
      { warmup: WARMUP },
    );
    await expectWithinBudget(measured, budgetFor(API_SOURCES.patchTask), 'PATCH task');
  });
});
