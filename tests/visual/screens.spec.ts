import type { ApiClient } from '../../src/api/index.ts';
import { buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, visualTest as test } from '../../src/fixtures/index.ts';
import {
  LoginPage,
  ProjectTasksPage,
  ShareDialog,
  TaskDetail,
  VisualMasks,
  freezeClock,
  untilAnimationsSettled,
} from '../../src/ui/index.ts';

// Screenshots of the 2.8.0 UI, compared only inside the pinned Playwright image
// (npm run test:visual; CLAUDE.md "Visual tests"). Every logged-in test is a fresh user
// (isolatedSession), so the seeds are fixed, not unique: the same titles render the same pixels.
// The clock is frozen (relative due dates) and masks come from VisualMasks only.

/** "Event planning" with three tasks; "Book the venue" has a due date. */
async function seedEventPlanning(api: ApiClient): Promise<number> {
  const project = (await api.projects.create(buildProject({ title: 'Event planning' }))).data();
  const tasks = [
    buildTask({ title: 'Book the venue', description: '', due_date: '2027-02-15T12:00:00Z' }),
    buildTask({ title: 'Send the invites', description: '' }),
    buildTask({ title: 'Order the catering', description: '' }),
  ];
  for (const task of tasks) (await api.tasks.create(project.id, task)).data();
  return project.id;
}

test.describe('Visual', { tag: ['@ui', '@visual'] }, () => {
  test('Login page', async ({ page }) => {
    // 1. [UI] Open /login logged out; the username field is autofocused.
    const login = new LoginPage(page);
    await login.goto();
    await expect(login.username).toBeFocused();
    await untilAnimationsSettled(page);

    // 2. [UI] The whole page: nothing on it is dynamic.
    await expect(page).toHaveScreenshot('login.png');
  });

  test('Empty project', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project without tasks.
    const { page, api, username } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject({ title: 'Empty project' }))).data();
    const tasksPage = new ProjectTasksPage(page);
    await freezeClock(page);

    // 2. [UI] Open the List view: empty state, "Add a task…" focused.
    await tasksPage.goto(project.id);
    await expect(tasksPage.emptyState).toBeVisible();
    await expect(tasksPage.newTask).toBeFocused();
    await untilAnimationsSettled(page);

    // 3. [UI] The whole page with the sidebar; the header is masked (VisualMasks.header).
    await expect(page).toHaveScreenshot('empty-project.png', {
      mask: new VisualMasks(page, username).all,
    });
  });

  test('List view with three tasks', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with "Event planning" and its three tasks.
    const { page, api, username } = await isolatedSession({ jwt: 'valid' });
    const projectId = await seedEventPlanning(api);
    const tasksPage = new ProjectTasksPage(page);
    await freezeClock(page);

    // 2. [UI] Open the List view and wait for the last task and the focused text box.
    await tasksPage.goto(projectId);
    await expect(tasksPage.task('Order the catering')).toBeVisible();
    await expect(tasksPage.newTask).toBeFocused();
    await untilAnimationsSettled(page);

    // 3. [UI] The whole page; "Due in …" is relative to the frozen clock.
    await expect(page).toHaveScreenshot('list.png', { mask: new VisualMasks(page, username).all });
  });

  test('Kanban view', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with "Event planning" and its three tasks.
    const { page, api, username } = await isolatedSession({ jwt: 'valid' });
    const projectId = await seedEventPlanning(api);
    const tasksPage = new ProjectTasksPage(page);
    await freezeClock(page);

    // 2. [UI] Open the project and switch to Kanban.
    await tasksPage.goto(projectId);
    await tasksPage.openView('Kanban');
    await expect(tasksPage.kanban.card('Order the catering')).toBeVisible();
    await untilAnimationsSettled(page);

    // 3. [UI] The whole page.
    await expect(page).toHaveScreenshot('kanban.png', {
      mask: new VisualMasks(page, username).all,
    });
  });

  test('Task detail with description, priority and due date', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a task that has a description, priority High and a due date.
    const { page, api, username } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject({ title: 'Conference' }))).data();
    const task = (
      await api.tasks.create(
        project.id,
        buildTask({
          title: 'Prepare the talk',
          description: '<p>Bring the slides.</p>',
          priority: 3,
          due_date: '2027-02-15T12:00:00Z',
        }),
      )
    ).data();
    const detail = new TaskDetail(page);
    await freezeClock(page);

    // 2. [UI] Open the task and wait for the description and the priority.
    await detail.goto(task.id);
    await expect(detail.description).toHaveText('Bring the slides.');
    await expect(detail.priority).toBeVisible();
    await untilAnimationsSettled(page);

    // 3. [UI] The viewport (1280 × 720); header and comment avatar masked.
    await expect(page).toHaveScreenshot('task-detail.png', {
      mask: new VisualMasks(page, username).all,
    });
  });

  test('Share dialog', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project that is not shared.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject({ title: 'Event planning' }))).data();
    const share = new ShareDialog(page);
    await freezeClock(page);

    // 2. [UI] Open the share dialog.
    await share.goto(project.id);
    await expect(share.noUsersMessage).toBeVisible();
    await untilAnimationsSettled(page);

    // 3. [UI] Only the dialog's card: the <dialog> covers the page, header included.
    await expect(share.card).toHaveScreenshot('share-dialog.png');
  });
});
