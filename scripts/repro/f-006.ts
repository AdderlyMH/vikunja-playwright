// F-006: detaching a label that is not on the task returns 403, not 404.
import { call, createId, newUser, result, unique } from './lib.ts';

const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, user.token, {
  title: unique('t'),
});
const labelId = await createId('/labels', user.token, { title: unique('label') });

await call('POST', `/tasks/${String(taskId)}/labels`, {
  token: user.token,
  body: { label_id: labelId },
});
const first = await call('DELETE', `/tasks/${String(taskId)}/labels/${String(labelId)}`, {
  token: user.token,
});
const second = await call('DELETE', `/tasks/${String(taskId)}/labels/${String(labelId)}`, {
  token: user.token,
});

result(
  'F-006',
  first.status === 204 && second.status === 403,
  `first detach ${String(first.status)}, second detach ${String(second.status)}`,
);
