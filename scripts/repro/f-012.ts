// F-012: the unauthenticated rate limit applies with RATELIMIT_ENABLED=false.
// The test stack raises it to 1000 (VIKUNJA_RATELIMIT_NOAUTHLIMIT), so this only exceeds it when the
// reported limit is small (the default is 10). It sends at most limit + 1 failed logins.
import { call, randomPassword, result, unique } from './lib.ts';

function failedLogin(quiet: boolean) {
  return call('POST', '/login', {
    body: { username: unique('nobody'), password: randomPassword() },
    quiet,
  });
}

const first = await failedLogin(false);
const limit = Number(first.headers.get('x-ratelimit-limit'));
console.log(
  `X-Ratelimit-Limit=${String(first.headers.get('x-ratelimit-limit'))} ` +
    `X-Ratelimit-Remaining=${String(first.headers.get('x-ratelimit-remaining'))} ` +
    `X-Ratelimit-Reset=${String(first.headers.get('x-ratelimit-reset'))}`,
);

if (!Number.isFinite(limit) || limit <= 0) {
  result('F-012', false, 'no X-Ratelimit-Limit header on POST /login');
} else if (limit > 50) {
  result(
    'F-012',
    true,
    `the limiter is active (limit ${String(limit)}). To see the 429, remove VIKUNJA_RATELIMIT_NOAUTHLIMIT ` +
      'from docker-compose.yml, recreate the container and run this again',
  );
} else {
  let status = first.status;
  for (let sent = 1; sent <= limit && status !== 429; sent++)
    status = (await failedLogin(true)).status;
  result(
    'F-012',
    status === 429,
    `status after ${String(limit + 1)} unauthenticated requests: ${String(status)}`,
  );
}
