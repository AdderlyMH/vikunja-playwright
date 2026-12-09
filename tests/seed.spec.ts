// Both the entry point for the Playwright agents and a UI smoke test run in CI: it must keep passing.
/**
 * Seed for the Playwright planner and generator agents (call their setup tools with
 * `project: "chromium"` and this file). It arranges data through the API as the UI owner and leaves
 * the page on the project's List view, already logged in as the owner (a fresh API login for this
 * test's context, from the fixtures; no setup project).
 */
import { buildProject, buildTask } from '../src/data/builders.ts';
import { expect, test } from '../src/fixtures/index.ts';
import { ProjectTasksPage } from '../src/ui/index.ts';

const TASK_TITLES = ['Write the release notes', 'Review the pull request', 'Plan the next sprint'];

test.describe('Seed', { tag: '@ui' }, () => {
  test('seed', async ({ page, ownerApi }) => {
    const project = (await ownerApi.projects.create(buildProject())).data();
    for (const title of TASK_TITLES) {
      (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    }

    const tasksPage = new ProjectTasksPage(page);
    await tasksPage.goto(project.id);

    for (const title of TASK_TITLES) await expect(tasksPage.task(title)).toBeVisible();
  });
});
