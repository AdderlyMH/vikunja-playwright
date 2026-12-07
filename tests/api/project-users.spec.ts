import { SHARE_PERMISSION } from '../../src/api/contracts.ts';
import { buildProject, buildTask } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/index.ts';

test.describe('Project sharing with users', { tag: '@api' }, () => {
  test('a read-only share lets the user read tasks but not edit them', async ({
    api,
    apiB,
    userB,
  }) => {
    const project = (await api.projects.create(buildProject())).data();
    const task = (await api.tasks.create(project.id, buildTask())).data();
    expect((await apiB.tasks.read(task.id)).status).toBe(403);

    const share = (
      await api.projectUsers.share(project.id, { username: userB.credentials.username })
    ).data();
    expect(share).toMatchObject({
      username: userB.credentials.username,
      permission: SHARE_PERMISSION.readOnly,
    });

    expect((await apiB.tasks.read(task.id)).data()).toMatchObject({
      id: task.id,
      title: task.title,
    });
    const patch = await apiB.tasks.patch(task.id, { title: 'edited by a read-only user' });
    expect(patch.status).toBe(403);
    expect((await api.tasks.read(task.id)).data().title).toBe(task.title);
  });
});
