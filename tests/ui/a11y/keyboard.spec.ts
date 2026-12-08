import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, finding, test } from '../../../src/fixtures/index.ts';
import { Keyboard, ProjectTasksPage, ShareDialog, TaskDetail } from '../../../src/ui/index.ts';

// Keyboard only: every key press goes through the Keyboard component (src/ui).
test.describe('Keyboard', { tag: ['@ui', '@a11y'] }, () => {
  test(
    'Create a task and open it with the keyboard',
    { annotation: finding('F-031') },
    async ({ page, ownerApi }) => {
      // 1. [API seed] With ownerApi, create a project with one task, so the List is shown.
      const project = (await ownerApi.projects.create(buildProject())).data();
      (
        await ownerApi.tasks.create(project.id, buildTask({ title: `Existing ${uniqueName('t')}` }))
      ).data();
      const tasksPage = new ProjectTasksPage(page);
      const detail = new TaskDetail(page);
      const keyboard = new Keyboard(page);

      // 2. [UI] Open the List view: "Add a task…" has focus on load.
      await tasksPage.goto(project.id);
      await expect(tasksPage.newTask).toBeFocused();

      // 3. [UI] Type a title and press Enter: the task is listed and focus stays in the text box.
      const title = `Call the caterer ${uniqueName('t')}`;
      await keyboard.type(title);
      await keyboard.enter();
      await expect(tasksPage.task(title)).toBeVisible();
      await expect(tasksPage.newTask).toBeFocused();
      await expect(tasksPage.newTask).toHaveValue('');

      // 4. [UI] Tab order: magic-prefix help, the new task's done checkbox, its link (new tasks
      //    are listed first).
      await keyboard.tab();
      await expect(tasksPage.magicPrefixHelp).toBeFocused();
      await keyboard.tab();
      await expect(tasksPage.doneCheckbox(title)).toBeFocused();
      await keyboard.tab();
      await expect(tasksPage.task(title)).toBeFocused();

      // 5. [UI] Enter opens the task. Focus is not moved into the task view: nothing has focus
      //    (F-031), so the next Tab starts again from the top of the page.
      await keyboard.enter();
      await expect(page).toHaveURL(/\/tasks\/\d+$/);
      await expect(detail.title).toHaveText(title);
      await expect(keyboard.focused).toHaveCount(0);
    },
  );

  test(
    'Share dialog: focus moves in, Tab stays inside, Escape closes it',
    { annotation: finding('F-031') },
    async ({ isolatedSession }) => {
      // 1. [API seed] A fresh user (short sidebar, so the Tab count is bounded) with a project.
      const { page, api } = await isolatedSession({ jwt: 'valid' });
      const project = (await api.projects.create(buildProject())).data();
      (await api.tasks.create(project.id, buildTask())).data();
      const tasksPage = new ProjectTasksPage(page);
      const share = new ShareDialog(page);
      const keyboard = new Keyboard(page);

      // 2. [UI] From "Add a task…" (focused on load), Shift+Tab back to the header's project
      //    settings menu button, open it with Enter and Tab to "Share".
      await tasksPage.goto(project.id);
      await expect(tasksPage.newTask).toBeFocused();
      await keyboard.tabTo(share.menuButton, { backwards: true });
      await keyboard.enter();
      await keyboard.tabTo(share.menuShareLink, { max: 10 });
      await keyboard.enter();

      // 3. [UI] The dialog opens and its first control has focus.
      await expect(share.root).toBeVisible();
      await expect(share.close).toBeFocused();

      // 4. [UI] Tab walks the dialog's controls in order. After "Cancel" focus leaves the page
      //    (a native modal <dialog>: Chrome moves it to the browser UI, nothing in the page has
      //    focus) and the next Tab is back on "Close dialog". Nothing behind the dialog is reached.
      const cycle = [
        share.userSearch,
        share.shareWithUserButton,
        share.teamSearch,
        share.shareWithTeamButton,
        share.createLinkShare,
        share.cancel,
      ];
      for (const control of cycle) {
        await keyboard.tab();
        await expect(control).toBeFocused();
      }
      await keyboard.tab();
      await expect(keyboard.focused).toHaveCount(0);
      await keyboard.tab();
      await expect(share.close).toBeFocused();
      await expect(keyboard.focusedIn(share.root)).toHaveCount(1);

      // 5. [UI] Escape closes the dialog and goes back to the List view. Focus does not return to
      //    the menu button that opened it: it lands on "Add a task…" again (F-031).
      await keyboard.escape();
      await expect(share.root).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/projects/${String(project.id)}/\\d+$`));
      await expect(tasksPage.newTask).toBeFocused();
      await expect(share.menuButton).not.toBeFocused();
    },
  );
});
