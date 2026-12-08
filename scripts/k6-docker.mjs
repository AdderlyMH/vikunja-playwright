// Runs a k6 scenario (perf/k6/vikunja.ts) in the pinned grafana/k6 image against the local stack.
// Usage: node scripts/k6-docker.mjs <smoke|load|mix> [k6 run args…]
//   npm run perf:k6:smoke | perf:k6:load | perf:k6:mix
//
// Same pattern as scripts/visual-docker.mjs: finds the running vikunja container through docker
// compose and joins its network namespace, so http://localhost:3456 inside the container is Vikunja.
// The repo is mounted read-only; the end-of-test summary goes to .cache/perf/k6-<scenario>.json
// (gitignored). No secrets are needed (users are registered by the script); env is passed by name
// or as plain, non-secret values. The exit code is k6's (99 when a threshold failed).
//
// Local only: it writes thousands of rows. Wipe them afterwards with `npm run reset` (or the next
// test run's global setup); see CLAUDE.md "Performance tests".
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** k6 2.4.0 (AGPL-3.0). Change tag and digest together. Multi-platform index digest, 2026-12-08. */
const IMAGE =
  'grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276';
const PLATFORM = 'linux/amd64';
const SCENARIOS = new Set(['smoke', 'load', 'mix']);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(REPO, '.cache', 'perf');

function fail(message) {
  console.error(`k6-docker: ${message}`);
  process.exit(1);
}

const [scenario, ...args] = process.argv.slice(2);
if (scenario === undefined || !SCENARIOS.has(scenario)) {
  fail(`usage: node scripts/k6-docker.mjs <${[...SCENARIOS].join('|')}> [k6 run args…]`);
}

let container = '';
try {
  container = execFileSync('docker', ['compose', 'ps', '--status', 'running', '-q', 'vikunja'], {
    cwd: REPO,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
} catch {
  fail('`docker compose ps` failed. Is Docker running?');
}
if (container === '') fail('the vikunja container is not running. Start it: npm run stack:up');

mkdirSync(OUT_DIR, { recursive: true });
// On Linux/macOS run as the invoking user, so the summary file in the bind mount is writable and
// owned by them (the image's own user is uid 12345). Docker Desktop on Windows maps it anyway.
const user =
  typeof process.getuid === 'function' && typeof process.getgid === 'function'
    ? ['--user', `${String(process.getuid())}:${String(process.getgid())}`]
    : [];

const dockerArgs = [
  'run',
  '--rm',
  '--platform',
  PLATFORM,
  '--network',
  `container:${container}`,
  ...user,
  '--volume',
  `${REPO}:/work:ro`,
  '--volume',
  `${OUT_DIR}:/out`,
  '--env',
  'BASE_URL=http://localhost:3456',
  '--env',
  `SCENARIO=${scenario}`,
  IMAGE,
  'run',
  '--summary-export',
  `/out/k6-${scenario}.json`,
  ...args,
  '/work/perf/k6/vikunja.ts',
];
console.log(
  `k6-docker: ${scenario} in ${IMAGE.split('@')[0] ?? IMAGE} (${PLATFORM}), network of ` +
    `${container.slice(0, 12)}, summary .cache/perf/k6-${scenario}.json`,
);
const child = spawn('docker', dockerArgs, { stdio: 'inherit', windowsHide: true });
child.on('error', (error) => fail(`could not start docker: ${error.message}`));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
