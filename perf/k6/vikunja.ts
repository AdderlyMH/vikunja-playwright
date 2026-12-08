/**
 * k6 load scripts for the local Docker stack (CLAUDE.md "Performance tests"). Run through
 * scripts/k6-docker.mjs (npm run perf:k6:smoke | perf:k6:load | perf:k6:mix), never against a shared
 * or production instance: it registers users and writes thousands of rows.
 *
 * SCENARIO (env):
 * - smoke: 1 VU, 30 s, the mixed iteration (reads and writes).
 * - load:  0 → 10 VUs over 30 s, 10 VUs for 60 s, 10 → 0 over 15 s, the mixed iteration.
 * - mix:   60 s of a read-heavy group (8 VUs: list tasks, get task) next to a write group (2 VUs:
 *          create task, patch task).
 *
 * Every VU uses its own user, registered and logged in by setup() through the API (at most 10 users,
 * well under the stack's raised unauthenticated limit of 1000 per minute). Thresholds: see THRESHOLDS.
 */
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import http, { type RefinedResponse, type ResponseType } from 'k6/http';
import type { Options } from 'k6/options';

const BASE = `${__ENV['BASE_URL'] ?? 'http://localhost:3456'}/api/v2`;
type Scenario = 'smoke' | 'load' | 'mix';
const SCENARIO = (__ENV['SCENARIO'] ?? 'smoke') as Scenario;
/** Think time between iterations, s: keeps the model closer to people than to a tight loop. */
const THINK = 0.5;
/** Tasks seeded per user, so reads have something to list. */
const SEED_TASKS = 5;

/**
 * p95 budgets per request name, ms. Rule (as in src/perf/budgets.ts): max(3 × smoke p95, floor 150).
 * Smoke measured 2026-12-08 on the local stack (1 VU, 30 s, 52 iterations): p95 list 16.7,
 * get 10.2, create 43.2, patch 24.0 ms → 3× = 50, 31, 130, 72 → all at the floor. The floor
 * matches the Playwright API floor (API_FLOOR.p95 in src/perf/budgets.ts).
 */
const P95_MS = { list_tasks: 150, get_task: 150, create_task: 150, patch_task: 150 } as const;

const THRESHOLDS: NonNullable<Options['thresholds']> = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  ...Object.fromEntries(
    Object.entries(P95_MS).map(([name, p95]) => [
      `http_req_duration{name:${name}}`,
      [`p(95)<${String(p95)}`],
    ]),
  ),
};

const SCENARIOS: Record<Scenario, NonNullable<Options['scenarios']>> = {
  smoke: { smoke: { executor: 'constant-vus', vus: 1, duration: '30s', exec: 'mixed' } },
  load: {
    load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '60s', target: 10 },
        { duration: '15s', target: 0 },
      ],
      gracefulRampDown: '10s',
      exec: 'mixed',
    },
  },
  mix: {
    reads: { executor: 'constant-vus', vus: 8, duration: '60s', exec: 'reads' },
    writes: { executor: 'constant-vus', vus: 2, duration: '60s', exec: 'writes' },
  },
};

const USERS: Record<Scenario, number> = { smoke: 1, load: 10, mix: 10 };

export const options: Options = {
  scenarios: SCENARIOS[SCENARIO],
  thresholds: THRESHOLDS,
  setupTimeout: '120s',
  summaryTrendStats: ['min', 'med', 'p(95)', 'max', 'count'],
};

interface UserData {
  readonly token: string;
  readonly projectId: number;
  readonly taskId: number;
}

const json = { 'Content-Type': 'application/json' };

function post(path: string, body: object, token?: string, name = 'setup') {
  return http.post(`${BASE}${path}`, JSON.stringify(body), {
    headers: token === undefined ? json : { ...json, Authorization: `Bearer ${token}` },
    tags: { name },
  });
}

function idOf(response: RefinedResponse<ResponseType | undefined>): number {
  const id = response.json('id');
  return typeof id === 'number' ? id : 0;
}

/** Registers and logs in one user per VU and seeds a project with SEED_TASKS tasks each. */
export function setup(): UserData[] {
  const run = `${String(Date.now())}-${String(Math.floor(Math.random() * 1e6))}`;
  const users: UserData[] = [];
  for (let i = 0; i < USERS[SCENARIO]; i++) {
    const username = `k6-${run}-${String(i)}`;
    const password = `pw-${run}-${String(i)}-${String(Math.random()).slice(2)}`;
    const registered = post('/register', { username, password, email: `${username}@example.test` });
    if (registered.status !== 201) fail(`register: HTTP ${String(registered.status)}`);
    const login = post('/login', { username, password });
    const token = login.json('token');
    if (login.status !== 200 || typeof token !== 'string')
      fail(`login: HTTP ${String(login.status)}`);
    const project = post('/projects', { title: `k6 ${run} ${String(i)}` }, token);
    const projectId = idOf(project);
    if (projectId === 0) fail(`create project: HTTP ${String(project.status)}`);
    let taskId = 0;
    for (let t = 0; t < SEED_TASKS; t++) {
      taskId = idOf(
        post(`/projects/${String(projectId)}/tasks`, { title: `seed ${String(t)}` }, token),
      );
    }
    if (taskId === 0) fail('seed tasks failed');
    users.push({ token, projectId, taskId });
  }
  return users;
}

function me(users: UserData[]): UserData {
  const user = users[(exec.vu.idInTest - 1) % users.length];
  if (user === undefined) fail('no user for this VU');
  return user;
}

function auth(token: string, name: string) {
  return { headers: { ...json, Authorization: `Bearer ${token}` }, tags: { name } };
}

function readSet(user: UserData): void {
  const list = http.get(
    `${BASE}/projects/${String(user.projectId)}/tasks`,
    auth(user.token, 'list_tasks'),
  );
  check(list, {
    'list: 200': (r) => r.status === 200,
    'list: items is a non-empty array': (r) => {
      const items = r.json('items');
      return Array.isArray(items) && items.length > 0;
    },
  });
  const task = http.get(`${BASE}/tasks/${String(user.taskId)}`, auth(user.token, 'get_task'));
  check(task, {
    'get: 200': (r) => r.status === 200,
    'get: id round trips': (r) => idOf(r) === user.taskId,
  });
}

function writeSet(user: UserData): void {
  const title = `k6 task ${String(exec.vu.idInTest)}-${String(exec.vu.iterationInScenario)}`;
  const created = http.post(
    `${BASE}/projects/${String(user.projectId)}/tasks`,
    JSON.stringify({ title }),
    auth(user.token, 'create_task'),
  );
  const id = idOf(created);
  check(created, {
    'create: 201': (r) => r.status === 201,
    'create: id and title in the response': (r) => id > 0 && r.json('title') === title,
  });
  if (id === 0) return;
  const priority = 1 + (exec.vu.iterationInScenario % 4);
  const patched = http.patch(`${BASE}/tasks/${String(id)}`, JSON.stringify({ priority }), {
    headers: {
      'Content-Type': 'application/merge-patch+json',
      Authorization: `Bearer ${user.token}`,
    },
    tags: { name: 'patch_task' },
  });
  check(patched, {
    'patch: 200': (r) => r.status === 200,
    'patch: same id, new priority': (r) => idOf(r) === id && r.json('priority') === priority,
  });
}

export function mixed(users: UserData[]): void {
  const user = me(users);
  readSet(user);
  writeSet(user);
  sleep(THINK);
}

export function reads(users: UserData[]): void {
  readSet(me(users));
  sleep(THINK);
}

export function writes(users: UserData[]): void {
  writeSet(me(users));
  sleep(THINK);
}
