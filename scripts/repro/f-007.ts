// F-007: after DELETE, a project or task reads as 404 with codes 3018 / 4040 ("in the trash").
import { call, createId, get, newUser, result, unique } from './lib.ts';

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: unique('t'),
});

await call('DELETE', `/tasks/${String(taskId)}`, { token: user.token });
const task = await call('GET', `/tasks/${String(taskId)}`, { token: user.token });
await call('DELETE', `/projects/${String(projectId)}`, { token: user.token });
const project = await call('GET', `/projects/${String(projectId)}`, { token: user.token });

result(
  'F-007',
  task.status === 404 &&
    get(task.body, 'code') === 4040 &&
    project.status === 404 &&
    get(project.body, 'code') === 3018,
  `task ${String(task.status)}/${String(get(task.body, 'code'))}, project ${String(project.status)}/${String(get(project.body, 'code'))}`,
);
