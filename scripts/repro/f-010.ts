// F-010: user B on user A's project and task: always 403, with inconsistent bodies.
import { call, createId, get, newUser, result, unique } from './lib.ts';

const a = await newUser('owner');
const b = await newUser('other');
const projectId = await createId('/projects', a.token, { title: unique('p') });
const taskId = await createId(`/projects/${String(projectId)}/tasks`, a.token, {
  title: unique('t'),
});
const p = `/projects/${String(projectId)}`;
const t = `/tasks/${String(taskId)}`;
const patch = 'application/merge-patch+json' as const;

const attempts: [string, () => ReturnType<typeof call>][] = [
  [`GET ${p}`, () => call('GET', p, { token: b.token, quiet: true })],
  [`PUT ${p}`, () => call('PUT', p, { token: b.token, body: { title: 'x' }, quiet: true })],
  [
    `PATCH ${p}`,
    () =>
      call('PATCH', p, { token: b.token, body: { title: 'x' }, contentType: patch, quiet: true }),
  ],
  [`DELETE ${p}`, () => call('DELETE', p, { token: b.token, quiet: true })],
  [`GET ${t}`, () => call('GET', t, { token: b.token, quiet: true })],
  [`PUT ${t}`, () => call('PUT', t, { token: b.token, body: { title: 'x' }, quiet: true })],
  [
    `PATCH ${t}`,
    () =>
      call('PATCH', t, { token: b.token, body: { done: true }, contentType: patch, quiet: true }),
  ],
  [`DELETE ${t}`, () => call('DELETE', t, { token: b.token, quiet: true })],
  [`GET ${p}/tasks`, () => call('GET', `${p}/tasks`, { token: b.token, quiet: true })],
  [
    `POST ${p}/tasks`,
    () => call('POST', `${p}/tasks`, { token: b.token, body: { title: 'x' }, quiet: true }),
  ],
];

const statuses: number[] = [];
for (const [label, attempt] of attempts) {
  const reply = await attempt();
  statuses.push(reply.status);
  console.log(
    `${label.padEnd(28)} ${String(reply.status)}  detail=${JSON.stringify(get(reply.body, 'detail'))} code=${String(get(reply.body, 'code'))}`,
  );
}
result(
  'F-010',
  statuses.every((status) => status === 403),
  `statuses: ${statuses.join(', ')}`,
);
