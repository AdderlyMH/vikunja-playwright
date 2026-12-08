import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, expectSteady, finding, test } from '../../../src/fixtures/index.ts';
import { API_ROUTES, AppShell, Notifications, TaskDetail } from '../../../src/ui/index.ts';

// Forced conditions: the browser context is put offline with context.setOffline, and the in-flight
// request is held and aborted with page.route. Nothing here comes from a real network outage.
test.describe('Offline', { tag: ['@ui', '@mocked'] }, () => {
  test('Offline screen replaces the task and goes away without a reload', async ({
    page,
    ownerApi,
    mocks,
  }) => {
    // 1. [API seed] With ownerApi, create a project and a task.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const title = `Water the plants ${uniqueName('t')}`;
    const task = (await ownerApi.tasks.create(project.id, buildTask({ title }))).data();
    const detail = new TaskDetail(page);
    const shell = new AppShell(page);
    await detail.goto(task.id);
    await expect(page).toHaveTitle(`${title} | Vikunja`);
    const pageLoads = shell.countPageLoads();

    // 2. [UI] Go offline: the app replaces the whole page with "You are offline.".
    const goOnline = await mocks.goOffline();
    await expect(shell.offlineHeading).toBeVisible();
    await expect(detail.title).toBeHidden();

    // 3. [UI] Back online: the task view returns by itself, without a page load, and saves work.
    await goOnline();
    await expect(detail.title).toHaveText(title);
    await expect(shell.offlineHeading).toBeHidden();
    expect(pageLoads()).toBe(0);
    const renamed = `Water the garden ${uniqueName('t')}`;
    await detail.rename(renamed);
    expect((await ownerApi.tasks.read(task.id)).data().title).toBe(renamed);
  });

  test(
    'Save in flight when the connection drops is lost without an error',
    { annotation: finding('F-018') },
    async ({ page, ownerApi, mocks }) => {
      // 1. [API seed] With ownerApi, create a project and a task.
      const project = (await ownerApi.projects.create(buildProject())).data();
      const oldTitle = `Pay the invoice ${uniqueName('t')}`;
      const task = (await ownerApi.tasks.create(project.id, buildTask({ title: oldTitle }))).data();
      const detail = new TaskDetail(page);
      const shell = new AppShell(page);
      const notifications = new Notifications(page);
      await detail.goto(task.id);
      await expect(page).toHaveTitle(`${oldTitle} | Vikunja`);

      // 2. [UI] Rename; the PATCH is held before it reaches the server. Then the connection drops
      //    and the held request fails with a network error.
      const patch = await mocks.hold(API_ROUTES.taskPatch);
      const newTitle = `Pay the invoice today ${uniqueName('t')}`;
      const renaming = detail.rename(newTitle, { expect: 'aborted' });
      await patch.arrived();
      const goOnline = await mocks.goOffline();
      await expect(shell.offlineHeading).toBeVisible();
      await patch.abort('internetdisconnected');
      await renaming;

      // 3. [UI] Back online: the task view shows the old title again, no error toast appears, the
      //    save is not retried and the stored title stays the old one (F-018).
      await goOnline();
      await expect(detail.title).toHaveText(oldTitle);
      await expect(page).toHaveTitle(`${oldTitle} | Vikunja`);
      await expectSteady(
        async () => ({
          errorToasts: await notifications.errors.count(),
          patches: patch.calls(),
          stored: (await ownerApi.tasks.read(task.id)).data().title,
        }),
        { errorToasts: 0, patches: 1, stored: oldTitle },
      );
    },
  );
});
