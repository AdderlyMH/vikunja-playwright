import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { LoginPage, ProjectTasksPage, ShareDialog, TaskDetail } from '../../../src/ui/index.ts';

// ARIA snapshots of small, stable regions only (roles, names, states), never a whole page.
// Dynamic text (titles, task indexes) is matched with a regex.
test.describe('ARIA snapshots', { tag: ['@ui', '@a11y'] }, () => {
  test.describe('logged out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('Login form', async ({ page }) => {
      // 1. [UI] Open /login.
      const login = new LoginPage(page);
      await login.goto();
      await expect(login.submit).toBeVisible();

      // 2. [UI] Every field has its label as its accessible name.
      await expect(login.form).toMatchAriaSnapshot(`
        - text: Username Or Email Address
        - textbox "Username Or Email Address":
          - /placeholder: e.g. frederick
        - text: Password
        - link "Forgot your password?":
          - /url: /get-password-reset
        - textbox "Password":
          - /placeholder: Your password
        - button "Show the password"
        - checkbox "Stay logged in"
        - text: Stay logged in
        - button "Login"
        - paragraph:
          - text: Don't have an account yet?
          - link "Create account":
            - /url: /register
      `);
    });
  });

  test('List empty state', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project without tasks.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const tasksPage = new ProjectTasksPage(page);

    // 2. [UI] Open the List view.
    await tasksPage.goto(project.id);
    await expect(tasksPage.emptyState).toBeVisible();

    // 3. [UI] A plain paragraph (no status or heading role) with the "Create a task." button.
    await expect(tasksPage.emptyState).toMatchAriaSnapshot(`
      - paragraph:
        - text: This project is currently empty.
        - button "Create a task."
    `);
  });

  test('Task detail header, priority and done button', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a task with priority High.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Prepare the talk ${uniqueName('t')}`;
    const task = (
      await ownerApi.tasks.create(project.id, buildTask({ title, priority: 3 }))
    ).data();
    const detail = new TaskDetail(page);

    // 2. [UI] Open the task.
    await detail.goto(task.id);
    await expect(detail.title).toHaveText(title);

    // 3. [UI] Header: the "#<index>" button and the h1, whose accessible name is "Title" (its
    //    aria-label), not the task title; the title is its content.
    await expect(detail.header).toMatchAriaSnapshot(`
      - button /^#[0-9]+$/
      - heading "Title" [level=1]: /^Prepare the talk t-[0-9a-f]{12}$/
    `);
    // 4. [UI] Priority: a named combobox with the stored value selected.
    await expect(detail.priority).toMatchAriaSnapshot(`
      - combobox "Priority":
        - option "Unset"
        - option "Low"
        - option "Medium"
        - option "High" [selected]
        - option "Urgent"
        - option "DO NOW"
    `);
    // 5. [UI] Done: a button, not a checkbox or switch, so no checked state is exposed.
    await expect(detail.markDone).toMatchAriaSnapshot(`- button "Mark task done!"`);
  });

  test('Share dialog', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project that is not shared.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const share = new ShareDialog(page);

    // 2. [UI] Open the share dialog.
    await share.goto(project.id);
    await expect(share.noUsersMessage).toBeVisible();

    // 3. [UI] A named dialog; its header and footer are a banner and a contentinfo landmark; both
    //    "Share" buttons are disabled until a user or team is picked.
    await expect(share.root).toMatchAriaSnapshot(`
      - dialog "Share this project":
        - button "Close dialog"
        - banner:
          - paragraph: Share this project
        - heading "Shared with these users" [level=3]
        - paragraph:
          - combobox "Search for a user to share this project with"
        - paragraph:
          - button "Share" [disabled]
        - paragraph: Not shared with any users yet.
        - heading "Shared with these teams" [level=3]
        - paragraph:
          - combobox "Search for a team to share this project with"
        - paragraph:
          - button "Share" [disabled]
        - paragraph: Not shared with any teams yet.
        - heading "Share Links What is a share link?" [level=3]
        - button "Create a link share"
        - contentinfo:
          - button "Cancel"
    `);
  });
});
