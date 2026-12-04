import { buildProject } from '../../src/data/builders.ts';
import { uniqueName } from '../../src/data/unique.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';
import { projectIdentity } from './support/compare.ts';

const UNKNOWN_ID = 2_000_000_000;
const ZERO_TIME = '0001-01-01T00:00:00Z';

test.describe('Projects', { tag: '@api' }, () => {
  test('creates a project', async ({ api, userA }) => {
    const input = buildProject();

    const project = (await api.projects.create(input)).data();

    expect(project.title).toBe(input.title);
    expect(project.description).toBe(input.description);
    expect(project.owner.id).toBe(userA.user.id);
  });

  test('reads a project by id', async ({ api }) => {
    const created = (await api.projects.create(buildProject())).data();

    const read = (await api.projects.read(created.id)).data();

    expect(projectIdentity(read)).toEqual(projectIdentity(created));
  });

  test(
    'create response timestamps differ from what reads return',
    { annotation: finding('F-013') },
    async ({ api }) => {
      const created = (await api.projects.create(buildProject())).data();
      const read = (await api.projects.read(created.id)).data();

      // Create: sub-second precision and zero-time owner dates. Read: whole seconds, real dates.
      expect(created.owner.created).toBe(ZERO_TIME);
      expect(read.owner.created).not.toBe(ZERO_TIME);
      expect(read.created).toMatch(/:\d{2}Z$/);
      expect(Math.floor(Date.parse(created.created) / 1000)).toBe(Date.parse(read.created) / 1000);
    },
  );

  test(
    'PUT updates the title and keeps omitted fields',
    { annotation: finding('F-004') },
    async ({ api }) => {
      const created = (
        await api.projects.create(buildProject({ description: 'original description' }))
      ).data();
      const title = uniqueName('renamed');

      const updated = (await api.projects.replace(created.id, { title })).data();

      expect(updated.title).toBe(title);
      // A replace would clear the omitted description. Vikunja keeps it (F-004).
      expect(updated.description).toBe('original description');
      expect((await api.projects.read(created.id)).data()).toMatchObject({
        title,
        description: 'original description',
      });
    },
  );

  test('PATCH (merge patch) changes only the given fields', async ({ api }) => {
    const created = (await api.projects.create(buildProject({ hex_color: 'aabbcc' }))).data();
    const title = uniqueName('patched');

    const patched = (await api.projects.patch(created.id, { title })).data();

    expect(patched).toMatchObject({
      id: created.id,
      title,
      description: created.description,
      hex_color: 'aabbcc',
    });
  });

  test(
    'deletes a project, which then reads as 404 "in the trash"',
    { annotation: finding('F-007') },
    async ({ api }) => {
      const created = (await api.projects.create(buildProject())).data();

      await test.step('DELETE returns 204', async () => {
        const response = await api.projects.remove(created.id);
        expect(response.status).toBe(204);
        expect(response.body).toBeUndefined();
      });

      await test.step('GET returns 404 with code 3018', async () => {
        const response = await api.projects.read(created.id);
        expect(response.status).toBe(404);
        expect(response.problem()).toMatchObject({ status: 404, code: 3018 });
      });

      await test.step('the list no longer contains it', async () => {
        const page = (await api.projects.list({ q: created.title })).data();
        expect(page.items ?? []).not.toContainEqual(expect.objectContaining({ id: created.id }));
      });
    },
  );

  test('lists projects including a new one', async ({ api }) => {
    const created = (await api.projects.create(buildProject())).data();

    const page = (await api.projects.list({ q: created.title })).data();

    expect(page.items?.map(projectIdentity)).toContainEqual(projectIdentity(created));
    expect(page.total).toBeGreaterThanOrEqual(1);
    expect(page.page).toBe(1);
  });

  test('returns 404 for an unknown project id', async ({ api }) => {
    const response = await api.projects.read(UNKNOWN_ID);

    expect(response.status).toBe(404);
    expect(response.problem()).toMatchObject({
      status: 404,
      code: 3001,
      detail: 'This project does not exist.',
    });
  });

  test('rejects an empty title with 422 on create and on update', async ({ api }) => {
    await test.step('POST', async () => {
      const response = await api.projects.create({ title: '' });
      expect(response.status).toBe(422);
      expect(response.problem().errors).toContainEqual(
        expect.objectContaining({ location: 'body.title', message: 'expected length >= 1' }),
      );
    });

    await test.step('PUT', async () => {
      const created = (await api.projects.create(buildProject())).data();
      const response = await api.projects.replace(created.id, { title: '' });
      expect(response.status).toBe(422);
      expect(response.problem().errors).toContainEqual(
        expect.objectContaining({ location: 'body.title' }),
      );
      expect((await api.projects.read(created.id)).data().title).toBe(created.title);
    });
  });
});
