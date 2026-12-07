import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { TaskDetail } from '../../../src/ui/index.ts';

test.describe('Complete task', { tag: '@ui' }, () => {
  test('Complete a task from the task detail', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project and a task 'Review the pull request <suffix>'.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Review the pull request ${uniqueName('t')}`;
    const task = (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    const detail = new TaskDetail(page);

    // 2. [UI] Open the task detail and mark the task done.
    await detail.goto(task.id);
    await expect(detail.markDone).toBeVisible();
    await detail.complete();
    await expect(detail.markUndone).toBeVisible();

    // 3. [UI] Reload the page and check that the task is still done.
    await expect.poll(async () => (await ownerApi.tasks.read(task.id)).data().done).toBe(true);
    await page.reload();
    await expect(detail.markUndone).toBeVisible();
    await expect(detail.markDone).toBeHidden();
  });
});
