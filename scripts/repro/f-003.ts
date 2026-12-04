// F-003: registration without an email fails with 400 and a message about username and password.
import { call, get, randomPassword, result, unique } from './lib.ts';

const reply = await call('POST', '/register', {
  body: { username: unique('repro'), password: randomPassword() },
});

result(
  'F-003',
  reply.status === 400 &&
    get(reply.body, 'code') === 1004 &&
    get(reply.body, 'detail') === 'Please specify a username and a password.',
  `status ${String(reply.status)}, detail ${JSON.stringify(get(reply.body, 'detail'))}`,
);
