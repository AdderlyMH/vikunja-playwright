import { expectViolations, scan, type KnownViolations } from '../../../src/a11y/index.ts';
import type { ApiClient } from '../../../src/api/index.ts';
import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import {
  API_ROUTES,
  AppShell,
  LoginPage,
  ProjectTasksPage,
  RegisterPage,
  ShareDialog,
  TaskDetail,
} from '../../../src/ui/index.ts';

// Whole-page axe scans (src/a11y), one per UI state that was identical in 3 of 3 probe runs.
// Logged-in states run as a fresh user (isolatedSession), so the sidebar holds only that user's
// Inbox and the test's project: the shared owner collects every project of the run, and the
// sidebar is part of every scan. The seed is fixed, because layout changes the result: with a 4th
// task the List page scrolls and axe reports the sidebar contrast as "needs review" instead of a
// violation (probe, 2026-12-07).

// Recorded violations, shared by the states that show them (docs/findings.md).
const AUTH_PAGE: KnownViolations = {
  'page-has-heading-one': { finding: 'F-027', nodes: 1 },
  region: { finding: 'F-027', nodes: 1 },
  'target-size': { finding: 'F-022', nodes: 1 },
};
/** The sidebar's active project title and "Powered by Vikunja" (F-021). */
const SIDEBAR_CONTRAST = { finding: 'F-021', nodes: 2 } as const;
/** The magic-prefix help icon button next to "Add a task…" (F-023). */
const MAGIC_HELP_TARGET = { finding: 'F-023', nodes: 1 } as const;

/** A project with three tasks, the first with a due date (the List shows it as a `<time>`). */
async function seedThreeTasks(api: ApiClient): Promise<{ projectId: number; last: string }> {
  const project = (await api.projects.create(buildProject())).data();
  const first = `Book the venue ${uniqueName('t')}`;
  const second = `Send the invites ${uniqueName('t')}`;
  const last = `Order the catering ${uniqueName('t')}`;
  (
    await api.tasks.create(
      project.id,
      buildTask({ title: first, due_date: '2027-02-15T12:00:00Z' }),
    )
  ).data();
  for (const title of [second, last]) {
    (await api.tasks.create(project.id, buildTask({ title }))).data();
  }
  return { projectId: project.id, last };
}

test.describe('Axe scans, logged out', { tag: ['@ui', '@a11y'] }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Login page', async ({ page }) => {
    // 1. [UI] Open /login and wait for the form.
    const login = new LoginPage(page);
    await login.goto();
    await expect(login.submit).toBeVisible();

    // 2. [UI] Only the recorded violations: no h1, the side image outside landmarks (F-027), and
    //    the small password toggle (F-022).
    await expectViolations(await scan(page), AUTH_PAGE);
  });

  test('Register page', async ({ page }) => {
    // 1. [UI] Open /register and wait for the form.
    const register = new RegisterPage(page);
    await register.goto();
    await expect(register.submit).toBeVisible();

    // 2. [UI] The same layout and the same violations as the login page.
    await expectViolations(await scan(page), AUTH_PAGE);
  });
});

test.describe('Axe scans, logged in', { tag: ['@ui', '@a11y'] }, () => {
  test('List view with three tasks', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view and wait for the last task.
    await tasksPage.goto(projectId);
    await expect(tasksPage.task(last)).toBeVisible();

    // 3. [UI] Recorded: aria-expanded on the due date's <time> (F-024), sidebar contrast (F-021),
    //    the task list's <ul> with <div> children (F-025), the small magic-prefix button (F-023).
    await expectViolations(await scan(page), {
      'aria-allowed-attr': { finding: 'F-024', nodes: 1 },
      'color-contrast': SIDEBAR_CONTRAST,
      list: { finding: 'F-025', nodes: 1 },
      'target-size': MAGIC_HELP_TARGET,
    });
  });

  test('Table view', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project and switch to the Table view.
    await tasksPage.goto(projectId);
    await tasksPage.openView('Table');
    await expect(tasksPage.tableRow(last)).toBeVisible();

    // 3. [UI] Only the magic-prefix button (F-023). The page scrolls, so axe reports the sidebar
    //    contrast as "needs review" here, not as a violation.
    await expectViolations(await scan(page), { 'target-size': MAGIC_HELP_TARGET });
  });

  test('Kanban view', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the project and switch to the Kanban view.
    await tasksPage.goto(projectId);
    await tasksPage.openView('Kanban');
    await expect(tasksPage.kanban.card(last)).toBeVisible();

    // 3. [UI] No violations.
    await expectViolations(await scan(page), {});
  });

  test('Task detail with description, priority and due date', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a task that has a description, a priority and a due date.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject())).data();
    const task = (
      await api.tasks.create(
        project.id,
        buildTask({
          title: `Prepare the talk ${uniqueName('t')}`,
          description: '<p>Bring the slides.</p>',
          priority: 3,
          due_date: '2027-02-15T12:00:00Z',
        }),
      )
    ).data();
    const detail = new TaskDetail(page);

    // 2. [UI] Open the task and wait for the description and the priority.
    await detail.goto(task.id);
    await expect(detail.description).toHaveText('Bring the slides.');
    await expect(detail.priority).toBeVisible();

    // 3. [UI] Recorded: the comment editor's aria-label without a role (F-026); 6 low-contrast
    //    nodes: 5 in the task view (F-020) and "Powered by Vikunja" in the sidebar (F-021).
    await expectViolations(await scan(page), {
      'aria-prohibited-attr': { finding: 'F-026', nodes: 1 },
      'color-contrast': { finding: ['F-020', 'F-021'], nodes: 6 },
    });
  });

  test('Share dialog', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project that is not shared.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject())).data();
    const share = new ShareDialog(page);

    // 2. [UI] Open the share dialog.
    await share.goto(project.id);
    await expect(share.noUsersMessage).toBeVisible();

    // 3. [UI] No violations (the modal dialog makes the page behind it inert, so axe skips it).
    await expectViolations(await scan(page), {});
  });

  test('Filters dialog', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view, then the Filters dialog.
    await tasksPage.goto(projectId);
    await expect(tasksPage.task(last)).toBeVisible();
    await tasksPage.filtersButton.click();
    await expect(tasksPage.filterQuery).toBeVisible();

    // 3. [UI] Recorded: the dialog's header and footer are banner and contentinfo landmarks
    //    inside another landmark (F-028).
    await expectViolations(await scan(page), {
      'landmark-banner-is-top-level': { finding: 'F-028', nodes: 1 },
      'landmark-contentinfo-is-top-level': { finding: 'F-028', nodes: 1 },
    });
  });

  test('Empty project', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project without tasks.
    const { page, api } = await isolatedSession({ jwt: 'valid' });
    const project = (await api.projects.create(buildProject())).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view: the empty state shows.
    await tasksPage.goto(project.id);
    await expect(tasksPage.emptyState).toBeVisible();

    // 3. [UI] Recorded: sidebar contrast (F-021) and the magic-prefix button (F-023).
    await expectViolations(await scan(page), {
      'color-contrast': SIDEBAR_CONTRAST,
      'target-size': MAGIC_HELP_TARGET,
    });
  });

  test('Offline screen', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api, mocks } = await isolatedSession({ jwt: 'valid' });
    const { projectId, last } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);
    const shell = new AppShell(page);

    // 2. [UI] Open the List view, then put the browser offline (context.setOffline, not a mock).
    await tasksPage.goto(projectId);
    await expect(tasksPage.task(last)).toBeVisible();
    await mocks.goOffline();
    await expect(shell.offlineHeading).toBeVisible();

    // 3. [UI] Recorded: the offline screen has no main landmark and its text sits outside any
    //    landmark (F-029).
    await expectViolations(await scan(page), {
      'landmark-one-main': { finding: 'F-029', nodes: 1 },
      region: { finding: 'F-029', nodes: 1 },
    });
  });

  test('List view while its task request is held', async ({ isolatedSession }) => {
    // 1. [API seed] A fresh user with a project of three tasks.
    const { page, api, mocks } = await isolatedSession({ jwt: 'valid' });
    const { projectId } = await seedThreeTasks(api);
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view with its task request held before it reaches the backend (the
    //    one mock in this folder), and wait for the CSS spinner.
    const list = await mocks.hold(API_ROUTES.viewTasks);
    await tasksPage.goto(projectId, { waitForList: false });
    await list.arrived();
    await expect(tasksPage.loadingIndicator).toBeVisible();

    // 3. [UI] Recorded: sidebar contrast (F-021) and the magic-prefix button (F-023). The loading
    //    state itself is not announced (F-030, see loading-state.spec.ts); axe has no rule for that.
    await expectViolations(await scan(page), {
      'color-contrast': SIDEBAR_CONTRAST,
      'target-size': MAGIC_HELP_TARGET,
    });
    expect(list.calls()).toBe(1);
  });
});
