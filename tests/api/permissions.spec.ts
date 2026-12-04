import { buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';
import { projectIdentity } from './support/compare.ts';

// The spec documents no 4xx codes. The observed codes are recorded in docs/findings.md F-010.
test.describe('Permissions: user B and user A’s data', { tag: '@api' }, () => {
  test(
    'user B cannot read, update or delete user A’s project',
    { annotation: finding('F-010') },
    async ({ api, apiB }) => {
      const project = (await api.projects.create(buildProject())).data();

      await test.step('read: 403', async () => {
        const response = await apiB.projects.read(project.id);
        expect(response.status).toBe(403);
        expect(response.problem().status).toBe(403);
      });

      await test.step('PUT: 403', async () => {
        const response = await apiB.projects.replace(project.id, { title: 'taken over' });
        expect(response.status).toBe(403);
      });

      await test.step('PATCH: 403', async () => {
        const response = await apiB.projects.patch(project.id, { title: 'taken over' });
        expect(response.status).toBe(403);
      });

      await test.step('DELETE: 403', async () => {
        const response = await apiB.projects.remove(project.id);
        expect(response.status).toBe(403);
      });

      await test.step('list: B does not see it', async () => {
        const page = (await apiB.projects.list({ q: project.title })).data();
        expect(page.items ?? []).not.toContainEqual(expect.objectContaining({ id: project.id }));
      });

      await test.step('user A still sees it unchanged', async () => {
        const read = (await api.projects.read(project.id)).data();
        expect(projectIdentity(read)).toEqual(projectIdentity(project));
      });
    },
  );

  test(
    'user B cannot read, update or delete user A’s tasks',
    { annotation: finding('F-010') },
    async ({ api, apiB }) => {
      const project = (await api.projects.create(buildProject())).data();
      const task = (await api.tasks.create(project.id, buildTask())).data();

      await test.step('read: 403', async () => {
        expect((await apiB.tasks.read(task.id)).status).toBe(403);
      });

      await test.step('PUT: 403', async () => {
        expect((await apiB.tasks.replace(task.id, { title: 'taken over' })).status).toBe(403);
      });

      await test.step('PATCH (mark done): 403', async () => {
        expect((await apiB.tasks.patch(task.id, { done: true })).status).toBe(403);
      });

      await test.step('DELETE: 403', async () => {
        expect((await apiB.tasks.remove(task.id)).status).toBe(403);
      });

      await test.step('list the project’s tasks: 403 with code 7003', async () => {
        const response = await apiB.tasks.listInProject(project.id);
        expect(response.status).toBe(403);
        expect(response.problem()).toMatchObject({ status: 403, code: 7003 });
      });

      await test.step('create a task in A’s project: 403', async () => {
        expect((await apiB.tasks.create(project.id, buildTask())).status).toBe(403);
      });

      await test.step('user A still sees the task unchanged', async () => {
        const read = (await api.tasks.read(task.id)).data();
        expect(read).toMatchObject({ id: task.id, title: task.title, done: false });
      });
    },
  );
});
