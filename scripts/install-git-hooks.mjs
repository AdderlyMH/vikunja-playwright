// Points git at .githooks/. Runs from npm "prepare". It is a no-op outside a git checkout
// (e.g. a tarball install) and in CI.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (process.env.CI || !existsSync('.git')) {
  process.exit(0);
}

const result = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'inherit' });
if (result.status !== 0) {
  console.warn('Could not set core.hooksPath. Run: git config core.hooksPath .githooks');
}
