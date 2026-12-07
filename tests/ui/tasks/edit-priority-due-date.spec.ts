import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { TaskDetail } from '../../../src/ui/index.ts';

test.describe('Edit task', { tag: '@ui' }, () => {
  test('Set priority and due date', async ({ page, ownerApi }) => {
    // 1. [API seed] With ownerApi, create a project and a task with no priority and no due date.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const task = (await ownerApi.tasks.create(project.id, buildTask())).data();
    const detail = new TaskDetail(page);

    // 2. [UI] TaskDetail.goto(taskId).
    await detail.goto(task.id);
    await expect(detail.setPriority).toBeVisible();
    await expect(detail.setDueDate).toBeVisible();

    // 3. [UI] TaskDetail.choosePriority('High').
    await detail.choosePriority('High');
    await expect(detail.priority).toHaveValue('3');

    // 4. [UI] TaskDetail.chooseDueDate(new Date('2027-02-15T00:00:00Z')).
    await detail.chooseDueDate(new Date('2027-02-15T00:00:00Z'));
    await expect(detail.removeDueDate).toBeVisible();
    await expect
      .poll(async () => {
        const saved = (await ownerApi.tasks.read(task.id)).data();
        return { priority: saved.priority, dueDate: saved.due_date.slice(0, 10) };
      })
      .toEqual({ priority: 3, dueDate: '2027-02-15' });

    // 5. [UI] Reload the page.
    await page.reload();
    await expect(detail.priority).toHaveValue('3');
    await expect(detail.removeDueDate).toBeVisible();
  });
});
