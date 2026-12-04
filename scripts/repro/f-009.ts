// F-009: POST /register returns 500 when another write runs at the same time (SQLite backend only).
// Usage: node scripts/repro/f-009.ts [rounds=20]
import { call, newUser, randomPassword, result, tally, unique } from './lib.ts';

const rounds = Number(process.argv[2] ?? '20');

function register() {
  const username = unique('f009');
  return call('POST', '/register', {
    body: { username, password: randomPassword(), email: `${username}@example.test` },
    quiet: true,
  });
}

const other = await newUser('f009');
const rows: [string, number[]][] = [];

async function measure(label: string, alongside: () => Promise<unknown>[]): Promise<void> {
  const statuses: number[] = [];
  for (let round = 0; round < rounds; round++) {
    const [reply] = await Promise.all([register(), ...alongside()]);
    statuses.push(reply.status);
  }
  rows.push([label, statuses]);
  console.log(`register ${label}: ${tally(statuses)}`);
}

await measure('beside 6 project creates', () =>
  Array.from({ length: 6 }, () =>
    call('POST', '/projects', { token: other.token, body: { title: unique('p') }, quiet: true }),
  ),
);
await measure('beside 1 login', () => [
  call('POST', '/login', {
    body: { username: other.username, password: other.password },
    quiet: true,
  }),
]);
await measure('beside 6 reads', () =>
  Array.from({ length: 6 }, () => call('GET', '/projects', { token: other.token, quiet: true })),
);
await measure('serial', () => []);

const failures = rows.flatMap(([, statuses]) => statuses).filter((status) => status >= 500).length;
result(
  'F-009',
  failures > 0,
  `${String(failures)} of ${String(rounds * rows.length)} registrations returned 5xx`,
);
