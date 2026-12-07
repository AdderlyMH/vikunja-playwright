import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Filter tasks', { tag: '@ui' }, () => {
  test('Filter completed tasks', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project with one open task and one task marked done.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const openTitle = `Write the release notes ${uniqueName('t')}`;
    const doneTitle = `Plan the next sprint ${uniqueName('t')}`;
    (await ownerApi.tasks.create(project.id, buildTask({ title: openTitle }))).data();
    const doneTask = (
      await ownerApi.tasks.create(project.id, buildTask({ title: doneTitle }))
    ).data();
    expect((await ownerApi.tasks.patch(doneTask.id, { done: true })).data().done).toBe(true);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project, then the Table view.
    await tasksPage.goto(project.id);
    await tasksPage.openView('Table');
    await expect(tasksPage.tableRows).toHaveCount(2);

    // 3. [UI] Filter by done = true: only the done task remains.
    await tasksPage.filter('done = true');
    await expect(page).toHaveURL(/filter=/);
    await expect(tasksPage.tableRows).toHaveCount(1);
    await expect(tasksPage.tableRow(doneTitle)).toBeVisible();
    await expect(tasksPage.tableRow(openTitle)).toBeHidden();
  });
});
