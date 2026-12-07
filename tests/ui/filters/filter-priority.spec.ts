import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Filter tasks', { tag: '@ui' }, () => {
  test('Filter by priority in the Table view', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project and three tasks with priority 1, 3 and 5.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const lowTitle = `Tidy the backlog ${uniqueName('t')}`;
    const highTitle = `Fix the login bug ${uniqueName('t')}`;
    const urgentTitle = `Restore the database ${uniqueName('t')}`;
    (await ownerApi.tasks.create(project.id, buildTask({ title: lowTitle, priority: 1 }))).data();
    (await ownerApi.tasks.create(project.id, buildTask({ title: highTitle, priority: 3 }))).data();
    (
      await ownerApi.tasks.create(project.id, buildTask({ title: urgentTitle, priority: 5 }))
    ).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project, then the Table view.
    await tasksPage.goto(project.id);
    await tasksPage.openView('Table');
    await expect(tasksPage.tableRows).toHaveCount(3);

    // 3. [UI] Filter by priority >= 3: only the priority 3 and priority 5 tasks remain.
    await tasksPage.filter('priority >= 3');
    await expect(page).toHaveURL(/filter=/);
    await expect(tasksPage.tableRows).toHaveCount(2);
    await expect(tasksPage.tableRow(highTitle)).toBeVisible();
    await expect(tasksPage.tableRow(urgentTitle)).toBeVisible();
    await expect(tasksPage.tableRow(lowTitle)).toBeHidden();
  });
});
