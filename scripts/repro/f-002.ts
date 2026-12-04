// F-002: a wrong password returns 403 (code 1011), not 401.
import { call, get, newUser, randomPassword, result } from './lib.ts';

const user = await newUser();
const reply = await call('POST', '/login', {
  body: { username: user.username, password: randomPassword() },
});

result(
  'F-002',
  reply.status === 403 && get(reply.body, 'code') === 1011,
  `status ${String(reply.status)}, code ${String(get(reply.body, 'code'))}`,
);
