import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, expectSteady, finding, test } from '../../../src/fixtures/index.ts';
import {
  API_ROUTES,
  FORBIDDEN,
  Notifications,
  ProjectTasksPage,
  SERVER_ERROR,
  TaskDetail,
  type ExpectedAnswer,
  type MockedRoute,
  type Mocks,
} from '../../../src/ui/index.ts';

// Forced failures: the API answers below are produced with page.route, not by the server.
interface RenameFailure {
  readonly name: string;
  readonly mock: (mocks: Mocks) => Promise<MockedRoute>;
  readonly answer: ExpectedAnswer;
  /** The message in the error toast (checked 2026-12-07). */
  readonly message: string;
}

const RENAME_FAILURES: readonly RenameFailure[] = [
  {
    name: 'server error 500',
    mock: (mocks) => mocks.failWith(API_ROUTES.taskPatch, SERVER_ERROR),
    answer: { status: 500 },
    message: 'unexpected error occurred',
  },
  {
    name: 'forbidden 403',
    mock: (mocks) => mocks.failWith(API_ROUTES.taskPatch, FORBIDDEN),
    answer: { status: 403 },
    message: "You don't have the permission to see this",
  },
  {
    name: 'network abort',
    mock: (mocks) => mocks.abortWith(API_ROUTES.taskPatch, 'failed'),
    answer: 'aborted',
    message: 'Failed to fetch',
  },
];

test.describe('Save failures', { tag: ['@ui', '@mocked'] }, () => {
  for (const failure of RENAME_FAILURES) {
    test(
      `Failed rename keeps the stored title (${failure.name})`,
      { annotation: finding('F-016') },
      async ({ page, ownerApi, mocks }) => {
        // 1. [API seed] With ownerApi, create a project and a task.
        const project = (await ownerApi.projects.create(buildProject())).data();
        const oldTitle = `Draft the roadmap ${uniqueName('t')}`;
        const task = (
          await ownerApi.tasks.create(project.id, buildTask({ title: oldTitle }))
        ).data();
        const detail = new TaskDetail(page);
        const notifications = new Notifications(page);

        // 2. [UI] Open the task and rename it while the PATCH is forced to fail.
        await detail.goto(task.id);
        await expect(page).toHaveTitle(`${oldTitle} | Vikunja`);
        const mock = await failure.mock(mocks);
        const rejectedTitle = `Rejected title ${uniqueName('t')}`;
        await detail.rename(rejectedTitle, { expect: failure.answer });
        expect(mock.calls()).toBe(1);

        // 3. [UI] The error toast shows; the heading keeps the rejected text (F-016), while the tab
        //    title and the stored task keep the old title.
        await expect(notifications.message(failure.message)).toBeVisible();
        await expect(detail.title).toHaveText(rejectedTitle);
        await expect(page).toHaveTitle(`${oldTitle} | Vikunja`);
        expect((await ownerApi.tasks.read(task.id)).data().title).toBe(oldTitle);

        // 4. [UI] Without the mock, a priority save sends the app's copy, which has the old title.
        await mock.remove();
        await detail.choosePriority('High');
        const stored = (await ownerApi.tasks.read(task.id)).data();
        expect({ title: stored.title, priority: stored.priority }).toEqual({
          title: oldTitle,
          priority: 3,
        });
        expect(mock.calls()).toBe(1);

        // 5. [UI] A reload shows the old title.
        await page.reload();
        await expect(detail.title).toHaveText(oldTitle);
      },
    );
  }

  test('Failed create keeps the typed title and adds no task', async ({
    page,
    ownerApi,
    mocks,
  }) => {
    // 1. [API seed] With ownerApi, create an empty project.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const tasksPage = new ProjectTasksPage(page);
    const notifications = new Notifications(page);
    const title = `Write the changelog ${uniqueName('t')}`;

    // 2. [UI] Add a task while the bulk create is forced to answer 500.
    await tasksPage.goto(project.id);
    await expect(tasksPage.newTask).toBeVisible();
    const mock = await mocks.failWith(API_ROUTES.taskBulkCreate, SERVER_ERROR);
    await tasksPage.addTask(title, { expect: { status: 500 } });
    expect(mock.calls()).toBe(1);

    // 3. [UI] The error toast shows and the text box keeps the title; the project stays without
    //    tasks through the check window (polled through the API).
    await expect(notifications.message('unexpected error occurred')).toBeVisible();
    await expect(tasksPage.newTask).toHaveValue(title);
    await expectSteady(
      async () => (await ownerApi.tasks.listInProject(project.id)).data().items?.length ?? 0,
      0,
    );

    // 4. [UI] Without the mock, submitting the kept title creates exactly one task.
    await mock.remove();
    await tasksPage.addTask(title);
    await expect(tasksPage.task(title)).toBeVisible();
    await expect
      .poll(async () =>
        (await ownerApi.tasks.listInProject(project.id)).data().items?.map((item) => item.title),
      )
      .toEqual([title]);
    expect(mock.calls()).toBe(1);
  });
});
