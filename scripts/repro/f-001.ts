// F-001: 401 from the auth middleware is {code, message} with application/json, not problem+json.
import { call, get, result } from './lib.ts';

const noToken = await call('GET', '/projects');
const badToken = await call('GET', '/user', { token: 'not-a-real-token' });

const legacy = [noToken, badToken].every(
  (reply) =>
    reply.status === 401 &&
    !(reply.contentType ?? '').includes('application/problem+json') &&
    get(reply.body, 'code') === 11 &&
    typeof get(reply.body, 'message') === 'string',
);
result('F-001', legacy, 'both 401 bodies use the v1 shape {code: 11, message}');
