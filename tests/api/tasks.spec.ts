import type { ApiClient } from '../../src/api/index.ts';
import { buildProject, buildTask } from '../../src/data/builders.ts';
import { uniqueName } from '../../src/data/unique.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';

const UNKNOWN_ID = 2_000_000_000;
const ZERO_TIME = '0001-01-01T00:00:00Z';

/** Each test gets its own project, so lists and filters only see that test's tasks. */
async function newProject(api: ApiClient) {
  return (await api.projects.create(buildProject())).data();
}

test.describe('Tasks', { tag: '@api' }, () => {
  test('creates a task in a project', async ({ api, userA }) => {
    const project = await newProject(api);
    const input = buildTask();

    const task = (await api.tasks.create(project.id, input)).data();

    expect(task).toMatchObject({
      title: input.title,
      description: input.description,
      project_id: project.id,
      done: false,
    });
    expect(task.created_by.id).toBe(userA.user.id);
  });

  test(
    'stores priority and due date; unset they are 0 and the zero time',
    { annotation: finding('F-008') },
    async ({ api }) => {
      const project = await newProject(api);
      const dueDate = '2027-02-15T12:00:00Z';

      const created = (
        await api.tasks.create(project.id, buildTask({ priority: 3, due_date: dueDate }))
      ).data();
      expect(created).toMatchObject({ priority: 3, due_date: dueDate });

      const read = (await api.tasks.read(created.id)).data();
      expect(read).toMatchObject({ priority: 3, due_date: dueDate });

      // Unset: priority 0, due_date the zero time, not null or absent (F-008).
      const plain = (await api.tasks.create(project.id, buildTask())).data();
      expect(plain).toMatchObject({ priority: 0, due_date: ZERO_TIME });
    },
  );

  test('reads a task by id', async ({ api }) => {
    const project = await newProject(api);
    const created = (await api.tasks.create(project.id, buildTask())).data();

    const read = (await api.tasks.read(created.id)).data();

    expect(read).toMatchObject({ id: created.id, title: created.title, project_id: project.id });
  });

  test(
    'PUT replaces the task: omitted fields are reset',
    { annotation: [finding('F-004'), finding('F-014')] },
    async ({ api, userA }) => {
      const project = await newProject(api);
      const created = (
        await api.tasks.create(
          project.id,
          buildTask({ description: 'original description', priority: 3 }),
        )
      ).data();
      const title = uniqueName('renamed');

      const response = await api.tasks.replace(created.id, { title });

      await test.step('response: new title, cleared fields, but no created_by (F-014)', () => {
        const updated = response.data();
        expect(updated).toMatchObject({ id: created.id, title, description: '' });
        expect(updated.created_by).toBeNull();
        expect(updated.created).toBe(ZERO_TIME);
      });

      await test.step('stored task: replaced, unlike projects (F-004)', async () => {
        const readResponse = await api.tasks.read(created.id);
        const read = readResponse.data();
        expect(read).toMatchObject({ title, description: '', project_id: project.id });
        expect(readResponse.body).toMatchObject({ priority: 0 });
        expect(read.created_by.id).toBe(userA.user.id);
        expect(read.created).not.toBe(ZERO_TIME);
      });
    },
  );

  test('PATCH (merge patch) changes only the given fields', async ({ api }) => {
    const project = await newProject(api);
    const created = (await api.tasks.create(project.id, buildTask({ priority: 3 }))).data();
    const title = uniqueName('patched');

    const patched = (await api.tasks.patch(created.id, { title })).data();

    expect(patched).toMatchObject({ id: created.id, title, description: created.description });
    expect((await api.tasks.read(created.id)).body).toMatchObject({ priority: 3 });
  });

  test('marks a task done and sets done_at', { annotation: finding('F-008') }, async ({ api }) => {
    const project = await newProject(api);
    const created = (await api.tasks.create(project.id, buildTask())).data();
    // Not done: done_at is the zero time, not null or absent (F-008).
    expect(created.done_at).toBe(ZERO_TIME);

    const done = (await api.tasks.patch(created.id, { done: true })).data();

    expect(done.done).toBe(true);
    expect(done.done_at).not.toBe(ZERO_TIME);
    expect(Date.parse(done.done_at)).toBeGreaterThan(Date.parse(created.created) - 1_000);
  });

  test(
    'deletes a task, which then reads as 404 "in the trash"',
    { annotation: finding('F-007') },
    async ({ api }) => {
      const project = await newProject(api);
      const created = (await api.tasks.create(project.id, buildTask())).data();

      const response = await api.tasks.remove(created.id);
      expect(response.status).toBe(204);

      const read = await api.tasks.read(created.id);
      expect(read.status).toBe(404);
      expect(read.problem()).toMatchObject({ status: 404, code: 4040 });
    },
  );

  test('lists tasks in a project with a done filter', async ({ api }) => {
    const project = await newProject(api);
    const open = (await api.tasks.create(project.id, buildTask())).data();
    const finished = (await api.tasks.create(project.id, buildTask({ done: true }))).data();

    await test.step('without a filter both are listed', async () => {
      const page = (await api.tasks.listInProject(project.id)).data();
      expect(page.items?.map((task) => task.id).sort()).toEqual([open.id, finished.id].sort());
    });

    await test.step('done = true returns only the finished task', async () => {
      const page = (await api.tasks.listInProject(project.id, { filter: 'done = true' })).data();
      expect(page.items?.map((task) => task.id)).toEqual([finished.id]);
      expect(page.total).toBe(1);
    });

    await test.step('done = false returns only the open task', async () => {
      const page = (await api.tasks.listInProject(project.id, { filter: 'done = false' })).data();
      expect(page.items?.map((task) => task.id)).toEqual([open.id]);
    });
  });

  test('returns 404 for an unknown task id', async ({ api }) => {
    const response = await api.tasks.read(UNKNOWN_ID);

    expect(response.status).toBe(404);
    expect(response.problem()).toMatchObject({ status: 404, code: 4002 });
  });

  test('returns 404 when creating a task in an unknown project', async ({ api }) => {
    const response = await api.tasks.create(UNKNOWN_ID, buildTask());

    expect(response.status).toBe(404);
    expect(response.problem()).toMatchObject({ status: 404, code: 3001 });
  });

  test('rejects an empty title with 422', async ({ api }) => {
    const project = await newProject(api);

    const response = await api.tasks.create(project.id, { title: '' });

    expect(response.status).toBe(422);
    expect(response.problem().errors).toContainEqual(
      expect.objectContaining({ location: 'body.title', message: 'expected length >= 1' }),
    );
    const page = (await api.tasks.listInProject(project.id)).data();
    expect(page.items ?? []).toHaveLength(0);
  });
});
