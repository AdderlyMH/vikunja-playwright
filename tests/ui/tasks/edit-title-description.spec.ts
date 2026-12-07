import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, finding, test } from '../../../src/fixtures/index.ts';
import { TaskDetail } from '../../../src/ui/index.ts';

/** What the API stores after a one-line description is saved in the editor: `<p>text</p>`. */
const storedDescription = (text: string): string => `<p>${text}</p>`;

test.describe('Edit task', { tag: '@ui' }, () => {
  test(
    'Edit title and description',
    { annotation: finding('F-015') },
    async ({ page, ownerApi }) => {
      // 1. [API seed] With ownerApi, create a project and a task 'Draft the changelog <suffix>'.
      const suffix = uniqueName('t');
      const project = (await ownerApi.projects.create(buildProject())).data();
      // No description: the editor is editable at once (1.3 covers a saved one, read-only until Edit).
      const task = (
        await ownerApi.tasks.create(
          project.id,
          buildTask({ title: `Draft the changelog ${suffix}`, description: '' }),
        )
      ).data();
      const newTitle = `Draft the changelog v2 ${suffix}`;
      const newDescription = 'Rollback plan is ready';
      const detail = new TaskDetail(page);

      // 2. [UI] TaskDetail.goto(taskId).
      await detail.goto(task.id);
      await expect(detail.title).toHaveText(`Draft the changelog ${suffix}`);

      // 3. [UI] TaskDetail.rename('Draft the changelog v2 <suffix>').
      await detail.rename(newTitle);
      await expect
        .poll(async () => (await ownerApi.tasks.read(task.id)).data().title)
        .toBe(newTitle);

      // 4. [UI] TaskDetail.setDescription('Rollback plan is ready').
      await detail.setDescription(newDescription);
      // The editor stores HTML: one paragraph (checked 2026-12-07).
      await expect
        .poll(async () => (await ownerApi.tasks.read(task.id)).data().description)
        .toBe(storedDescription(newDescription));

      // 5. [UI] Reload the page.
      await page.reload();
      await expect(detail.title).toHaveText(newTitle);
      await expect(detail.description).toHaveText(newDescription);
      // Both fields in one check: a stale whole-task save could undo either edit (F-015).
      const stored = (await ownerApi.tasks.read(task.id)).data();
      expect({ title: stored.title, description: stored.description }).toEqual({
        title: newTitle,
        description: storedDescription(newDescription),
      });
    },
  );

  test('Replace an existing description', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project and a task with buildTask's default description.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const seeded = buildTask({ title: `Draft the changelog ${uniqueName('t')}` });
    const task = (await ownerApi.tasks.create(project.id, seeded)).data();
    const newDescription = 'Rollback plan is updated';
    const detail = new TaskDetail(page);

    // 2. [UI] TaskDetail.goto(taskId). - expect: the saved description is shown.
    await detail.goto(task.id);
    await expect(detail.title).toHaveText(task.title);
    await expect(detail.description).toHaveText(seeded.description ?? '');

    // 3. [UI] TaskDetail.setDescription('Rollback plan is updated') (clicks Edit first, then Save).
    await detail.setDescription(newDescription);
    // Exact: the old text must be gone, not merely the new text present (CI run, 2026-12-07).
    await expect
      .poll(async () => (await ownerApi.tasks.read(task.id)).data().description)
      .toBe(storedDescription(newDescription));

    // 4. [UI] Reload the page. - expect: the editor shows only the new description.
    await page.reload();
    await expect(detail.description).toHaveText(newDescription);
    expect((await ownerApi.tasks.read(task.id)).data().description).toBe(
      storedDescription(newDescription),
    );
  });
});
