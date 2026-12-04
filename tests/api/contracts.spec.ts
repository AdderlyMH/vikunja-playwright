/**
 * Real responses against the runtime contract (Zod) and against the spec's property lists.
 * Every client call already parses with Zod. This suite makes that explicit for each endpoint we
 * use, error bodies included, and catches undocumented fields.
 */
import { undocumentedKeys } from '../../src/api/spec.ts';
import type { Schemas } from '../../src/api/types.ts';
import { buildLabel, buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';

function expectOnlyDocumentedKeys(body: unknown, schema: keyof Schemas): void {
  expect(undocumentedKeys(body, schema), `undocumented keys in ${schema}`).toEqual([]);
}

test.describe('Response contracts', { tag: '@api' }, () => {
  test('auth responses parse and use only documented fields', async ({ api, userA, anonApi }) => {
    const me = await api.auth.currentUser();
    expect(me.data().id).toBe(userA.user.id);
    expectOnlyDocumentedKeys(me.body, 'UserInfoBody');

    const login = await anonApi.auth.login({
      username: userA.credentials.username,
      password: userA.credentials.password,
    });
    expect(login.data().token).not.toBe('');
    expectOnlyDocumentedKeys(login.body, 'AuthTokenBodyBody');
  });

  test('project responses parse and use only documented fields', async ({ api }) => {
    const created = await api.projects.create(buildProject());
    const project = created.data();
    expectOnlyDocumentedKeys(created.body, 'Project');

    const read = await api.projects.read(project.id);
    read.data();
    expectOnlyDocumentedKeys(read.body, 'ProjectReadBody');

    const list = await api.projects.list({ q: project.title });
    expect(list.data().items).toHaveLength(1);
    expectOnlyDocumentedKeys(list.body, 'PaginatedProject');
  });

  test('task responses parse and use only documented fields', async ({ api }) => {
    const project = (await api.projects.create(buildProject())).data();
    const created = await api.tasks.create(project.id, buildTask());
    const task = created.data();
    expectOnlyDocumentedKeys(created.body, 'Task');

    const read = await api.tasks.read(task.id);
    read.data();
    expectOnlyDocumentedKeys(read.body, 'TaskReadOneBody');

    const list = await api.tasks.listInProject(project.id);
    expect(list.data().items).toHaveLength(1);
    expectOnlyDocumentedKeys(list.body, 'PaginatedTask');
  });

  test(
    'label and task-label responses parse and use only documented fields',
    { annotation: finding('F-005') },
    async ({ api }) => {
      const project = (await api.projects.create(buildProject())).data();
      const task = (await api.tasks.create(project.id, buildTask())).data();

      const created = await api.labels.create(buildLabel());
      const label = created.data();
      expectOnlyDocumentedKeys(created.body, 'Label');

      const attached = await api.taskLabels.attach(task.id, label.id);
      attached.data();
      expectOnlyDocumentedKeys(attached.body, 'LabelTask');

      const list = await api.taskLabels.list(task.id);
      expect(list.data().items).toHaveLength(1);
      expectOnlyDocumentedKeys(list.body, 'PaginatedLabelWithTaskID');

      const bulk = await api.taskLabels.replaceAll(task.id, [label.id]);
      bulk.data();
      expectOnlyDocumentedKeys(bulk.body, 'LabelTaskBulk');
    },
  );

  test('documented errors are problem+json VikunjaErrorModel', async ({ api }) => {
    const notFound = await api.projects.read(2_000_000_000);
    expect(notFound.contentType).toContain('application/problem+json');
    expect(notFound.problem().status).toBe(404);
    expectOnlyDocumentedKeys(notFound.body, 'VikunjaErrorModel');

    const invalid = await api.projects.create({ title: '' });
    expect(invalid.contentType).toContain('application/problem+json');
    expect(invalid.problem().errors?.length).toBeGreaterThan(0);
    expectOnlyDocumentedKeys(invalid.body, 'VikunjaErrorModel');
  });

  test(
    '401 from the auth middleware is not problem+json',
    { annotation: finding('F-001') },
    async ({ anonApi }) => {
      const response = await anonApi.projects.list();

      expect(response.status).toBe(401);
      expect(response.contentType).not.toContain('application/problem+json');
      expect(response.legacyError()).toEqual({
        code: 11,
        message: 'missing, malformed, expired or otherwise invalid token provided',
      });
    },
  );
});
