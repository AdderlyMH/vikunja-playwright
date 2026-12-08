// Runs the visual tests (Playwright project `visual`) inside the pinned official Playwright image,
// so baselines are rendered by the same Linux, fonts and Chromium on Windows (Docker Desktop) and in
// GitHub Actions. Usage:
//
//   node scripts/visual-docker.mjs [playwright args…]      (npm run test:visual)
//   node scripts/visual-docker.mjs --update-snapshots      (npm run test:visual:update)
//
// One file, two roles:
// - On the host: checks the stack and the image version, then starts the container with the repo
//   mounted at /work, its own node_modules volume over /work/node_modules (never the host's Windows
//   modules) and the network namespace of the running vikunja container, so `localhost:3456` inside
//   is Vikunja itself (the frontend calls its public URL, http://localhost:3456, from the browser).
// - Inside the container (`--inside-container`): installs node_modules into the volume when the
//   lockfile or the image changed (`npm ci --ignore-scripts`: `prepare` would rewrite the mounted
//   repo's git config), then runs `playwright test --project=visual` with the forwarded args.
//
// Env is passed by name only (`-e NAME`), so no secret value appears in the docker command line or
// in logs. The exit code is Playwright's.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Must equal the exact @playwright/test version in package.json. Change tag and digest together. */
const IMAGE_TAG = 'v1.65.2-noble';
/** Multi-platform index digest of IMAGE_TAG (checked 2026-12-07). */
const IMAGE_DIGEST = 'sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5';
const IMAGE = `mcr.microsoft.com/playwright:${IMAGE_TAG}@${IMAGE_DIGEST}`;
/** amd64 everywhere: an arm64 host (Apple silicon) would render with a different Chromium build. */
const PLATFORM = 'linux/amd64';
const NODE_MODULES_VOLUME = 'vikunja-e2e-visual-node-modules';
const WORKDIR = '/work';
const INSIDE = '--inside-container';
/** The only address that works for the browser: the app's public URL (docker-compose.yml). */
const APP_PORT = '3456';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`visual-docker: ${message}`);
  process.exit(1);
}

function readJson(file) {
  return JSON.parse(readFileSync(path.join(REPO, file), 'utf8'));
}

function expectedPlaywrightVersion() {
  const version = readJson('package.json').devDependencies['@playwright/test'];
  if (`v${version}-noble` !== IMAGE_TAG) {
    fail(
      `@playwright/test is ${version} but the image is ${IMAGE_TAG}. Update IMAGE_TAG and ` +
        'IMAGE_DIGEST in scripts/visual-docker.mjs together (see CLAUDE.md "Visual tests").',
    );
  }
  return version;
}

async function host(args) {
  expectedPlaywrightVersion();
  // Loads .env into this process only (never printed); existing variables win, as in CI.
  const { config } = await import('dotenv');
  config({ path: path.join(REPO, '.env'), quiet: true });
  if (!process.env.VIKUNJA_TESTING_TOKEN) {
    fail('VIKUNJA_TESTING_TOKEN is not set (copy .env.example to .env, see CLAUDE.md).');
  }
  const port = process.env.VIKUNJA_PORT ?? APP_PORT;
  if (port !== APP_PORT) {
    fail(
      `VIKUNJA_PORT is ${port}. The visual tests need ${APP_PORT}: inside the container the ` +
        `browser reaches Vikunja on its container port ${APP_PORT}, and the frontend calls its ` +
        'public URL http://localhost:<VIKUNJA_PORT>, so the two must be equal.',
    );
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

  const dockerArgs = [
    'run',
    '--rm',
    '--init',
    '--platform',
    PLATFORM,
    // Chromium in Docker: Playwright's docs recommend the host IPC namespace (shared memory).
    '--ipc=host',
    '--network',
    `container:${container}`,
    '--volume',
    `${REPO}:${WORKDIR}`,
    '--volume',
    `${NODE_MODULES_VOLUME}:${WORKDIR}/node_modules`,
    '--workdir',
    WORKDIR,
    '--env',
    'VISUAL_IN_DOCKER=1',
    '--env',
    `BASE_URL=http://localhost:${APP_PORT}`,
    // By name: docker copies the value from this process's environment.
    '--env',
    'VIKUNJA_TESTING_TOKEN',
    ...(process.env.CI ? ['--env', 'CI'] : []),
    IMAGE,
    'node',
    'scripts/visual-docker.mjs',
    INSIDE,
    ...args,
  ];
  console.log(
    `visual-docker: ${IMAGE} (${PLATFORM}), network of container ${container.slice(0, 12)}`,
  );
  const child = spawn('docker', dockerArgs, { stdio: 'inherit', windowsHide: true });
  child.on('error', (error) => fail(`could not start docker: ${error.message}`));
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

function inside(args) {
  if (process.env.VISUAL_IN_DOCKER !== '1') fail(`${INSIDE} is for the container only.`);
  const version = expectedPlaywrightVersion();
  const stampFile = path.join(REPO, 'node_modules', '.visual-install-stamp');
  const stamp = createHash('sha256')
    .update(readFileSync(path.join(REPO, 'package-lock.json')))
    .update(`${IMAGE}|${process.version}`)
    .digest('hex');
  const installed = existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp;
  if (!installed) {
    console.log('visual-docker: npm ci into the node_modules volume (lockfile or image changed)');
    const npm = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: REPO,
      stdio: 'inherit',
    });
    if (npm.status !== 0) fail(`npm ci failed (exit ${String(npm.status)})`);
    writeFileSync(stampFile, stamp);
  }
  const actual = readJson('node_modules/@playwright/test/package.json').version;
  if (actual !== version) fail(`installed @playwright/test is ${actual}, expected ${version}`);

  const cli = path.join(REPO, 'node_modules', '@playwright', 'test', 'cli.js');
  const run = spawnSync(process.execPath, [cli, 'test', '--project=visual', ...args], {
    cwd: REPO,
    stdio: 'inherit',
  });
  process.exit(run.status ?? 1);
}

if (process.argv[2] === INSIDE) inside(process.argv.slice(3));
else await host(process.argv.slice(2));
