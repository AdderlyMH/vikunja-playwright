import type { ApiClient } from '../../src/api/index.ts';
import { buildLabel, buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';

async function newTask(api: ApiClient) {
  const project = (await api.projects.create(buildProject())).data();
  return (await api.tasks.create(project.id, buildTask())).data();
}

async function newLabel(api: ApiClient) {
  return (await api.labels.create(buildLabel())).data();
}

async function labelIdsOf(api: ApiClient, taskId: number): Promise<number[]> {
  const page = (await api.taskLabels.list(taskId)).data();
  return (page.items ?? []).map((label) => label.id).sort((a, b) => a - b);
}

test.describe('Labels and the task-label relation', { tag: '@api' }, () => {
  test('creates a label', async ({ api, userA }) => {
    const input = buildLabel({ hex_color: '1973ff' });

    const label = (await api.labels.create(input)).data();

    expect(label).toMatchObject({ title: input.title, hex_color: '1973ff' });
    expect(label.created_by.id).toBe(userA.user.id);
    // Not toEqual: create and read differ in timestamp precision (F-013).
    expect((await api.labels.read(label.id)).data()).toMatchObject({
      id: label.id,
      title: input.title,
      hex_color: '1973ff',
      created_by: { id: userA.user.id },
    });
  });

  test('rejects an empty label title with 422', async ({ api }) => {
    const response = await api.labels.create({ title: '' });

    expect(response.status).toBe(422);
    expect(response.problem().errors).toContainEqual(
      expect.objectContaining({ location: 'body.title' }),
    );
  });

  test('attaches a label to a task', async ({ api }) => {
    const task = await newTask(api);
    const label = await newLabel(api);

    const relation = (await api.taskLabels.attach(task.id, label.id)).data();

    expect(relation.label_id).toBe(label.id);
    expect(await labelIdsOf(api, task.id)).toEqual([label.id]);
    const read = (await api.tasks.read(task.id)).data();
    expect(read.labels?.map((l) => l.id)).toEqual([label.id]);
  });

  test('rejects attaching the same label twice with 400', async ({ api }) => {
    const task = await newTask(api);
    const label = await newLabel(api);
    (await api.taskLabels.attach(task.id, label.id)).data();

    const response = await api.taskLabels.attach(task.id, label.id);

    expect(response.status).toBe(400);
    expect(response.problem()).toMatchObject({ code: 8001 });
  });

  test(
    'replaces all labels with the bulk route',
    { annotation: finding('F-005') },
    async ({ api }) => {
      const task = await newTask(api);
      const [old, first, second] = [await newLabel(api), await newLabel(api), await newLabel(api)];
      (await api.taskLabels.attach(task.id, old.id)).data();

      const response = await api.taskLabels.replaceAll(task.id, [first.id, second.id]);

      await test.step('response echoes the ids, with stub label fields (F-005)', () => {
        expect(response.data().labels.map((l) => l.id)).toEqual([first.id, second.id]);
        expect(response.body).toMatchObject({
          labels: [
            { id: first.id, title: '', created_by: null },
            { id: second.id, title: '', created_by: null },
          ],
        });
      });

      await test.step('the task now has exactly the new labels', async () => {
        expect(await labelIdsOf(api, task.id)).toEqual([first.id, second.id].sort((a, b) => a - b));
      });
    },
  );

  test('detaches a label from a task', { annotation: finding('F-006') }, async ({ api }) => {
    const task = await newTask(api);
    const [keep, drop] = [await newLabel(api), await newLabel(api)];
    (await api.taskLabels.replaceAll(task.id, [keep.id, drop.id])).data();

    await test.step('DELETE returns 204 and the label is gone', async () => {
      const response = await api.taskLabels.detach(task.id, drop.id);
      expect(response.status).toBe(204);
      expect(await labelIdsOf(api, task.id)).toEqual([keep.id]);
    });

    await test.step('detaching it again returns 403, not 404 (F-006)', async () => {
      const response = await api.taskLabels.detach(task.id, drop.id);
      expect(response.status).toBe(403);
      expect(response.problem()).toMatchObject({ status: 403, detail: 'Forbidden' });
    });
  });
});
