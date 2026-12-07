import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Kanban', { tag: '@ui' }, () => {
  test('Move a card between buckets', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project with two tasks (they land in To-Do).
    const project = (await ownerApi.projects.create(buildProject())).data();
    const movedTitle = `Review the pull request ${uniqueName('t')}`;
    const otherTitle = `Write the release notes ${uniqueName('t')}`;
    (await ownerApi.tasks.create(project.id, buildTask({ title: movedTitle }))).data();
    (await ownerApi.tasks.create(project.id, buildTask({ title: otherTitle }))).data();
    const tasksPage = new ProjectTasksPage(page);
    const kanban = tasksPage.kanban;

    // 2. [UI] Open the project, then the Kanban view.
    await tasksPage.goto(project.id);
    await tasksPage.openView('Kanban');
    await expect(kanban.cards('To-Do')).toHaveCount(2);

    // 3. [UI] Move the card into the Doing bucket.
    await kanban.moveCard(movedTitle, 'Doing');
    await expect(kanban.cards('Doing')).toHaveCount(1);
    await expect(kanban.cards('To-Do')).toHaveCount(1);

    // 4. [UI] Reload the page: Doing holds exactly the moved card, To-Do only the other task.
    await page.reload();
    await expect(kanban.cards('Doing')).toHaveCount(1);
    await expect(kanban.card(movedTitle, 'Doing')).toBeVisible();
    await expect(kanban.cards('To-Do')).toHaveCount(1);
    await expect(kanban.card(otherTitle, 'To-Do')).toBeVisible();
  });
});
