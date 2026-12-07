import { buildProject } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Create task', { tag: '@ui' }, () => {
  test('a task added in the List view appears in the list and is saved', async ({
    page,
    ownerApi,
  }) => {
    // 1. [API seed] With ownerApi, create a project so the List starts empty.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Ship the hotfix ${uniqueName('t')}`;
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project's List view.
    await tasksPage.goto(project.id);

    // 3. [UI] Add the task.
    await tasksPage.addTask(title);
    await expect(tasksPage.task(title)).toBeVisible();
    await expect(tasksPage.newTask).toHaveValue('');

    // Confirm through the API that exactly this task was saved.
    await expect
      .poll(async () => {
        const { items } = (await ownerApi.tasks.listInProject(project.id)).data();
        return (items ?? []).map((task) => task.title);
      })
      .toEqual([title]);
  });
});
