import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Complete task', { tag: '@ui' }, () => {
  test('Complete a task from the List view', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project with two tasks.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const doneTitle = `Plan the next sprint ${uniqueName('t')}`;
    const openTitle = `Write the release notes ${uniqueName('t')}`;
    const doneTask = (
      await ownerApi.tasks.create(project.id, buildTask({ title: doneTitle }))
    ).data();
    (await ownerApi.tasks.create(project.id, buildTask({ title: openTitle }))).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view and tick the first task.
    await tasksPage.goto(project.id);
    await expect(tasksPage.task(doneTitle)).toBeVisible();
    await expect(tasksPage.task(openTitle)).toBeVisible();
    await tasksPage.toggleDone(doneTitle);
    await expect(tasksPage.doneCheckbox(doneTitle)).toBeChecked();
    await expect.poll(async () => (await ownerApi.tasks.read(doneTask.id)).data().done).toBe(true);

    // 3. [UI] Reload the page: the done task leaves the List, the other one stays.
    await page.reload();
    await expect(tasksPage.task(openTitle)).toBeVisible();
    await expect(tasksPage.task(doneTitle)).toBeHidden();
  });
});
