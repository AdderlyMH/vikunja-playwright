import { buildProject } from '../../../src/data/builders.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Create task', { tag: '@ui' }, () => {
  test('Add button is disabled with an empty title', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create an empty project.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project's List view and leave the 'Add a task…' textbox empty.
    await tasksPage.goto(project.id);
    await expect(tasksPage.newTask).toBeVisible();
    await expect(tasksPage.newTask).toHaveValue('');

    // 3. [UI] Check that the Add button is disabled while the textbox is empty.
    await expect(tasksPage.addTaskButton).toBeDisabled();

    // 4. [UI] Press Enter in the empty textbox.
    await tasksPage.submitNewTask();
    await expect(tasksPage.newTask).toHaveValue('');
    await expect(tasksPage.doneCheckboxes).toHaveCount(0);
    await expect
      .poll(async () => {
        const { items } = (await ownerApi.tasks.listInProject(project.id)).data();
        return (items ?? []).length;
      })
      .toBe(0);
  });
});
