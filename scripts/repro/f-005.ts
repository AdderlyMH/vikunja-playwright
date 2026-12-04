// F-005: bulk label replace returns stub labels (empty title, zero dates, created_by null).
import { call, createId, get, newUser, result, unique } from './lib.ts';

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: unique('t'),
});
const first = await createId('/labels', user.token, { title: unique('label') });
const second = await createId('/labels', user.token, { title: unique('label') });

const bulk = await call('PUT', `/tasks/${String(taskId)}/labels/bulk`, {
  token: user.token,
  body: { labels: [{ id: first }, { id: second }] },
});
const stored = await call('GET', `/tasks/${String(taskId)}/labels`, { token: user.token });

const stub =
  get(bulk.body, 'labels', 0, 'title') === '' &&
  get(bulk.body, 'labels', 0, 'created_by') === null &&
  get(bulk.body, 'labels', 0, 'created') === '0001-01-01T00:00:00Z';
const realTitle = get(stored.body, 'items', 0, 'title');
result(
  'F-005',
  stub && typeof realTitle === 'string' && realTitle !== '',
  `bulk response title ${JSON.stringify(get(bulk.body, 'labels', 0, 'title'))}, stored title ${JSON.stringify(realTitle)}`,
);
