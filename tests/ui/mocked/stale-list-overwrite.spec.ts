import { buildProject } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, finding, test } from '../../../src/fixtures/index.ts';
import { API_ROUTES, ProjectTasksPage } from '../../../src/ui/index.ts';

// Forced condition: the List's first task response is the real backend answer, fetched before the
// create, and delivered to the page only after the create's 201 (mocks.holdResponse). This pins the
// order that made create-task.spec.ts flaky (Phase 7.2: 5 of 300), it does not slow the server.
//
// The test asserts the correct behaviour and is marked as an expected failure on 2.8.0 (F-033: the
// task is stored but not listed). It fails only at the last assertion; once the app keeps the added
// task, the run reports an unexpected pass, and the marker and the finding can be removed.
test.describe('Stale task list after an add', { tag: ['@ui', '@mocked'] }, () => {
  test(
    'a task added while the first task list is in flight stays listed',
    { annotation: finding('F-033') },
    async ({ page, ownerApi, mocks }) => {
      // F-033: expected to fail until the app shows a task added during the first load.
      test.fail();
      // 1. [API seed] With ownerApi, create an empty project.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const title = `Water the plants ${uniqueName('t')}`;
      const tasksPage = new ProjectTasksPage(page);

      // 2. [UI] Open the List view; its first task request reaches the backend (empty project), and
      //    the answer is held back from the page.
      const list = await mocks.holdResponse(API_ROUTES.viewTasks);
      await tasksPage.goto(project.id, { waitForList: false });
      await list.arrived();

      // 3. [UI] Add a task while that answer is held; resolves on the create's 201.
      await tasksPage.addTask(title);

      // 4. [UI] Deliver the held (now stale) empty answer.
      await list.release();
      expect(list.calls()).toBe(1);

      // The create was stored.
      const { items } = (await ownerApi.tasks.listInProject(project.id)).data();
      expect((items ?? []).map((task) => task.title)).toEqual([title]);

      // The new task must still be listed after the stale answer arrives.
      await expect(tasksPage.task(title)).toBeVisible();
    },
  );
});
