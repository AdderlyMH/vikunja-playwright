import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Kanban', { tag: '@ui' }, () => {
  test('Completed task shows in the Done bucket', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project and a task.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Review the pull request ${uniqueName('t')}`;
    const task = (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    const tasksPage = new ProjectTasksPage(page);
    const detail = tasksPage.taskDetail;
    const kanban = tasksPage.kanban;

    // 2. [UI] Open the task detail and mark the task done.
    await detail.goto(task.id);
    await expect(detail.markDone).toBeVisible();
    await detail.complete();
    await expect(detail.markUndone).toBeVisible();
    await expect.poll(async () => (await ownerApi.tasks.read(task.id)).data().done).toBe(true);

    // 3. [UI] Open the project, then the Kanban view: the task is in Done, not in To-Do.
    await tasksPage.goto(project.id);
    await tasksPage.openView('Kanban');
    await expect(kanban.card(title, 'Done')).toBeVisible();
    await expect(kanban.card(title, 'To-Do')).toHaveCount(0);
  });
});
