// F-008: unset task dates are the Go zero time, not null or absent. `due_date: null` (create or merge
// patch) is accepted, although the spec types it as a non-nullable string, and stores the zero time.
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

const createdWithNull = await call('POST', `/projects/${String(projectId)}/tasks`, {
  token: user.token,
  body: { title: unique('t'), due_date: null },
});
const withDue = await call('POST', `/projects/${String(projectId)}/tasks`, {
  token: user.token,
  body: { title: unique('t'), due_date: '2027-02-15T12:00:00Z' },
});
const cleared = await call('PATCH', `/tasks/${String(get(withDue.body, 'id'))}`, {
  token: user.token,
  body: { due_date: null },
  contentType: 'application/merge-patch+json',
});

const nullAccepted =
  createdWithNull.status === 201 &&
  get(createdWithNull.body, 'due_date') === ZERO_TIME &&
  cleared.status === 200 &&
  get(cleared.body, 'due_date') === ZERO_TIME;

result(
  'F-008',
  zero.length === fields.length && nullAccepted,
  `zero-time fields: ${zero.join(', ') || 'none'}; due_date null → zero time on create ${String(createdWithNull.status)} and patch ${String(cleared.status)}`,
);
