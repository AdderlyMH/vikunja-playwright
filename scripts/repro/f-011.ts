// F-011: 12 concurrent task creates in one project return 500 (SQLite backend only).
// Usage: node scripts/repro/f-011.ts [rounds=3] [concurrency=12]
import { call, createId, get, newUser, result, tally, unique } from './lib.ts';

const rounds = Number(process.argv[2] ?? '3');
const concurrency = Number(process.argv[3] ?? '12');
const user = await newUser('f011');

let failures = 0;
for (let round = 1; round <= rounds; round++) {
  const projectId = await createId('/projects', user.token, { title: unique('p') });
  const replies = await Promise.all(
    Array.from({ length: concurrency }, () =>
      call('POST', `/projects/${String(projectId)}/tasks`, {
        token: user.token,
        body: { title: unique('t') },
        quiet: true,
      }),
    ),
  );
  const statuses = replies.map((reply) => reply.status);
  failures += statuses.filter((status) => status >= 500).length;
  const list = await call('GET', `/projects/${String(projectId)}/tasks`, {
    token: user.token,
    quiet: true,
  });
  console.log(
    `round ${String(round)}: ${tally(statuses)}; stored tasks: ${String(get(list.body, 'total'))}`,
  );
}
result(
  'F-011',
  failures > 0,
  `${String(failures)} of ${String(rounds * concurrency)} concurrent task creates returned 5xx`,
);
