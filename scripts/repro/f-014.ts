// F-014: the PUT /tasks/{task} response has created_by null and a zero created; the stored task has both.
import { call, createId, get, newUser, result, unique } from './lib.ts';

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: unique('t'),
});

const put = await call('PUT', `/tasks/${String(taskId)}`, {
  token: user.token,
  body: { title: unique('renamed') },
});
const read = await call('GET', `/tasks/${String(taskId)}`, { token: user.token });

result(
  'F-014',
  get(put.body, 'created_by') === null &&
    get(put.body, 'created') === '0001-01-01T00:00:00Z' &&
    get(read.body, 'created_by', 'id') === user.id &&
    get(read.body, 'created') !== '0001-01-01T00:00:00Z',
  `PUT created_by=${JSON.stringify(get(put.body, 'created_by'))} created=${String(get(put.body, 'created'))}; ` +
    `GET created_by.id=${String(get(read.body, 'created_by', 'id'))}`,
);
