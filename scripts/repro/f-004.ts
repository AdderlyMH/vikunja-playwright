// F-004: project PUT keeps omitted fields; task PUT resets them.
import { call, createId, get, newUser, result, unique } from './lib.ts';

const user = await newUser();

console.log('-- project');
const projectId = await createId('/projects', user.token, {
  title: unique('p'),
  description: 'original description',
});
await call('PUT', `/projects/${String(projectId)}`, {
  token: user.token,
  body: { title: unique('renamed') },
});
const project = await call('GET', `/projects/${String(projectId)}`, { token: user.token });

console.log('-- task, for comparison');
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: unique('t'),
  description: 'original description',
  priority: 3,
});
await call('PUT', `/tasks/${String(taskId)}`, {
  token: user.token,
  body: { title: unique('renamed') },
});
const task = await call('GET', `/tasks/${String(taskId)}`, { token: user.token });

const projectKept = get(project.body, 'description') === 'original description';
const taskReset = get(task.body, 'description') === '' && get(task.body, 'priority') === 0;
result(
  'F-004',
  projectKept && taskReset,
  `project description after PUT: ${JSON.stringify(get(project.body, 'description'))}; ` +
    `task description after PUT: ${JSON.stringify(get(task.body, 'description'))}`,
);
