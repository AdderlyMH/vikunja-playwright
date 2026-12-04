// F-013: a create response has nanosecond timestamps and zero-time owner dates; a read does not.
import { call, get, newUser, result, unique } from './lib.ts';

const user = await newUser();
const created = await call('POST', '/projects', {
  token: user.token,
  body: { title: unique('p') },
});
const id = get(created.body, 'id');
const read = await call('GET', `/projects/${String(id)}`, { token: user.token });

const createdAt = get(created.body, 'created');
const readAt = get(read.body, 'created');
const ownerZeroOnCreate = get(created.body, 'owner', 'created') === '0001-01-01T00:00:00Z';
const ownerRealOnRead = get(read.body, 'owner', 'created') !== '0001-01-01T00:00:00Z';
result(
  'F-013',
  typeof createdAt === 'string' &&
    /\.\d+Z$/.test(createdAt) &&
    typeof readAt === 'string' &&
    /:\d{2}Z$/.test(readAt) &&
    ownerZeroOnCreate &&
    ownerRealOnRead,
  `create.created=${String(createdAt)}, read.created=${String(readAt)}, ` +
    `create.owner.created=${String(get(created.body, 'owner', 'created'))}`,
);
