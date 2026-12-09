import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, finding, test } from '../../../src/fixtures/index.ts';
import { API_ROUTES, AppShell, ProjectTasksPage } from '../../../src/ui/index.ts';

// The only mock in tests/ui/a11y/ besides the held axe state: the task request is held at
// page.route before it reaches the backend, so the loading state can be inspected without a sleep.
test.describe('Loading state', { tag: ['@ui', '@a11y'] }, () => {
  test(
    'List loading state is not exposed to assistive technology',
    { annotation: finding('F-030') },
    async ({ page, ownerApi, mocks }) => {
      // 1. [API seed] With ownerApi, create a project with a task.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const title = `Book the band ${uniqueName('t')}`;
      (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
      const tasksPage = new ProjectTasksPage(page);
      const shell = new AppShell(page);

      // 2. [UI] Open the List view with its task request held.
      const list = await mocks.hold(API_ROUTES.viewTasks);
      await tasksPage.goto(project.id, { waitForList: false });
      await list.arrived();

      // 3. [UI] The CSS spinner shows, but nothing tells assistive technology: no aria-busy, no
      //    progressbar, no status text (F-030).
      await expect(tasksPage.loadingIndicator).toBeVisible();
      await expect(shell.busyRegions).toHaveCount(0);
      await expect(shell.progressbars).toHaveCount(0);
      await expect(shell.statusMessages).toHaveCount(0);

      // 4. [UI] Released: the task shows and the spinner goes, still with no announcement.
      await list.release();
      await expect(tasksPage.task(title)).toBeVisible();
      await expect(tasksPage.loadingIndicator).toBeHidden();
      await expect(shell.statusMessages).toHaveCount(0);
      expect(list.calls()).toBe(1);
    },
  );
});
