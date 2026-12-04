// F-008: unset task dates are the Go zero time, not null or absent.
import { call, createId, get, newUser, result, unique } from './lib.ts';

const ZERO_TIME = '0001-01-01T00:00:00Z';
const user = await newUser();
const projectId = await createId('/projects', user.token, { title: unique('p') });
const created = await call('POST', `/projects/${String(projectId)}/tasks`, {
  token: user.token,
  body: { title: unique('t') },
});

const fields = ['done_at', 'due_date', 'start_date', 'end_date'];
const zero = fields.filter((field) => get(created.body, field) === ZERO_TIME);
result('F-008', zero.length === fields.length, `zero-time fields: ${zero.join(', ') || 'none'}`);
