import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ProjectTasksPage } from '../../../src/ui/index.ts';

test.describe('Share project', { tag: '@ui' }, () => {
  test('Member gets read-only access', async ({ memberPage, ownerApi, uiUsers }) => {
    // 1. [API seed] With ownerApi, create a project with two tasks and share it (read only).
    const project = (await ownerApi.projects.create(buildProject())).data();
    const firstTitle = `Plan the next sprint ${uniqueName('t')}`;
    const secondTitle = `Write the release notes ${uniqueName('t')}`;
    (await ownerApi.tasks.create(project.id, buildTask({ title: firstTitle }))).data();
    (await ownerApi.tasks.create(project.id, buildTask({ title: secondTitle }))).data();
    (await ownerApi.projectUsers.share(project.id, { username: uiUsers.member.username })).data();
    const tasksPage = new ProjectTasksPage(memberPage);

    // 2. [UI] With memberPage, open /projects/{id}.
    await tasksPage.goto(project.id);
    await expect(tasksPage.task(firstTitle)).toBeVisible();
    await expect(tasksPage.task(secondTitle)).toBeVisible();
    await expect(tasksPage.sidebarProject(project.title)).toBeVisible();
    await expect(tasksPage.newTask).toHaveCount(0);
    await expect(tasksPage.doneCheckbox(firstTitle)).toBeDisabled();
    await expect(tasksPage.doneCheckbox(secondTitle)).toBeDisabled();
  });
});
