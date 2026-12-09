import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, expectSteady, finding, settledValue, test } from '../../../src/fixtures/index.ts';
import {
  API_ROUTES,
  LEGACY_401,
  Notifications,
  ProjectTasksPage,
  REFRESH_REJECTED,
  SERVER_ERROR,
} from '../../../src/ui/index.ts';

// Forced conditions: every failing answer below is produced with page.route, not by the server.
const AUTH_MESSAGE = 'missing, malformed, expired or otherwise invalid token provided';

test.describe('List and session failures', { tag: ['@ui', '@mocked'] }, () => {
  test(
    'Failed task list shows the empty state, then recovers',
    { annotation: finding('F-017') },
    async ({ page, ownerApi, mocks }) => {
      // 1. [API seed] With ownerApi, create a project with two tasks.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const firstTitle = `Book the venue ${uniqueName('t')}`;
      const titles = [firstTitle, `Send the invites ${uniqueName('t')}`];
      for (const title of titles) {
        (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
      }
      const tasksPage = new ProjectTasksPage(page);
      const notifications = new Notifications(page);

      // 2. [UI] Open the List view while the view's task list answers 500.
      const list = await mocks.failWith(API_ROUTES.viewTasks, SERVER_ERROR);
      await tasksPage.goto(project.id);

      // 3. [UI] After one retry the error toast shows and the List claims the project is empty
      //    (F-017), although it has two tasks. The app retries exactly once.
      await expect(tasksPage.emptyState).toBeVisible();
      await expect(notifications.message('unexpected error occurred')).toBeVisible();
      await expectSteady(() => Promise.resolve(list.calls()), 2);

      // 4. [UI] Without the mock, switching to Table and back to List shows the real tasks.
      await list.remove();
      await tasksPage.openView('Table');
      await expect(tasksPage.tableRow(firstTitle)).toBeVisible();
      await tasksPage.openView('List');
      for (const title of titles) await expect(tasksPage.task(title)).toBeVisible();
      await expect(tasksPage.emptyState).toBeHidden();
      expect(list.calls()).toBe(2);
    },
  );

  test(
    'Task list 401 with a rejected refresh stays on the project',
    { annotation: [finding('F-017'), finding('F-019')] },
    async ({ page, ownerApi, mocks }) => {
      // 1. [API seed] With ownerApi, create a project with a task.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const title = `Order the catering ${uniqueName('t')}`;
      (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
      const tasksPage = new ProjectTasksPage(page);
      const notifications = new Notifications(page);

      // 2. [UI] Open the List view while the task list answers 401 and every refresh is rejected:
      //    a dead session.
      const list = await mocks.failWith(API_ROUTES.viewTasks, LEGACY_401);
      const refresh = await mocks.failWith(API_ROUTES.tokenRefresh, REFRESH_REJECTED);
      await tasksPage.goto(project.id);

      // 3. [UI] The raw auth error and the empty state show, and the app never goes to /login
      //    (F-019). The list is retried exactly once, and the retry's 401 is followed by exactly one
      //    refresh. In total 3 or 4 refreshes: one per 401, plus one or two on load, whose timing
      //    varies (the second one sometimes lands after the first list request; 2026-12-07).
      await expect(tasksPage.emptyState).toBeVisible();
      await expect(notifications.message(AUTH_MESSAGE)).toBeVisible();
      const afterRetry = (): string[] => {
        const sequence = mocks.sequence();
        return sequence.slice(sequence.lastIndexOf('viewTasks'));
      };
      await expectSteady(() => Promise.resolve({ list: list.calls(), afterRetry: afterRetry() }), {
        list: 2,
        afterRetry: ['viewTasks', 'tokenRefresh'],
      });
      expect([3, 4]).toContain(refresh.calls());
      await expect(page).toHaveURL(new RegExp(`/projects/${String(project.id)}/\\d+$`));
    },
  );

  test(
    'Save 401 with a rejected refresh stays on the page',
    { annotation: finding('F-019') },
    async ({ page, ownerApi, mocks }) => {
      // 1. [API seed] With ownerApi, create a project with a task.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const title = `Confirm the speakers ${uniqueName('t')}`;
      const task = (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
      const tasksPage = new ProjectTasksPage(page);
      const notifications = new Notifications(page);

      // 2. [UI] Open the List view with every refresh rejected, and let the load-time refreshes (one
      //    or two) settle: a refresh still in flight when the 401 arrives is reused instead of a new
      //    one, which made the count after the 401 vary under load (2026-12-07).
      const refresh = await mocks.failWith(API_ROUTES.tokenRefresh, REFRESH_REJECTED);
      await tasksPage.goto(project.id);
      await expect(tasksPage.task(title)).toBeVisible();
      const loadRefreshes = await settledValue(() => Promise.resolve(refresh.calls()));
      expect([1, 2]).toContain(loadRefreshes);

      // 3. [UI] Tick the task while its PATCH answers 401.
      const patch = await mocks.failWith(API_ROUTES.taskPatch, LEGACY_401);
      await tasksPage.toggleDone(title, { expect: { status: 401 } });

      // 4. [UI] The raw auth error shows, the checkbox is unticked again, exactly one refresh follows
      //    the 401, the PATCH is not retried, and the page stays (F-019). Nothing is stored.
      await expect(notifications.message(AUTH_MESSAGE)).toBeVisible();
      await expect(tasksPage.doneCheckbox(title)).not.toBeChecked();
      const afterPatch = (): string[] => {
        const sequence = mocks.sequence();
        return sequence.slice(sequence.indexOf('taskPatch'));
      };
      await expectSteady(() => Promise.resolve(afterPatch()), ['taskPatch', 'tokenRefresh']);
      expect({ patch: patch.calls(), refresh: refresh.calls() }).toEqual({
        patch: 1,
        refresh: loadRefreshes + 1,
      });
      await expect(page).toHaveURL(new RegExp(`/projects/${String(project.id)}/\\d+$`));
      expect((await ownerApi.tasks.read(task.id)).data().done).toBe(false);
    },
  );

  test('Slow task list shows no empty state while loading', async ({ page, ownerApi, mocks }) => {
    // 1. [API seed] With ownerApi, create a project with two tasks.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const titles = [`Print the badges ${uniqueName('t')}`, `Test the projector ${uniqueName('t')}`];
    for (const title of titles) {
      (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    }
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view while its task list is held before it reaches the backend.
    const list = await mocks.hold(API_ROUTES.viewTasks);
    await tasksPage.goto(project.id, { waitForList: false });
    await list.arrived();

    // 3. [UI] While held: the view is there, but it shows neither tasks nor the empty state.
    await expect(tasksPage.newTask).toBeVisible();
    await expect(tasksPage.emptyState).toBeHidden();
    for (const title of titles) await expect(tasksPage.task(title)).toBeHidden();

    // 4. [UI] Released: the tasks appear, still without the empty state.
    await list.release();
    for (const title of titles) await expect(tasksPage.task(title)).toBeVisible();
    await expect(tasksPage.emptyState).toBeHidden();
    expect(list.calls()).toBe(1);
  });

  test('Empty task list shows the empty state', async ({ page, ownerApi, mocks }) => {
    // 1. [API seed] With ownerApi, create a project with a task.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Hidden by the mock ${uniqueName('t')}`;
    (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view while a successful task list is answered with no items: the
    //    contrast case for F-017, where the empty state is correct for what the app received.
    const list = await mocks.emptyList();
    await tasksPage.goto(project.id);

    // 3. [UI] The empty state and its "Create a task." button show, and no task is listed.
    await expect(tasksPage.emptyState).toBeVisible();
    await expect(tasksPage.createTaskButton).toBeVisible();
    await expect(tasksPage.doneCheckboxes).toHaveCount(0);
    expect(list.calls()).toBe(1);
  });
});
