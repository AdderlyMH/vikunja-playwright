// Git pre-commit: block secrets in staged changes, then lint and format-check the staged files.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { findSecrets, isSecretPath, isSecretScanExempt } from '../scripts/lib/secret-patterns.mjs';

const git = (...args) => {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
};

const root = git('rev-parse', '--show-toplevel').trim();
const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
  .split('\0')
  .filter(Boolean);

let failed = false;
const fail = (message) => {
  console.error(`pre-commit: ${message}`);
  failed = true;
};

// 1. Secret files.
for (const file of staged.filter(isSecretPath)) {
  fail(`${file} is a secret file and must not be committed.`);
}

// 2. Secrets in added lines (each file is reported, the value never is).
for (const file of staged) {
  // openapi/*.json and src/api/generated/schema.d.ts: the generated public spec from our own test
  // container and the types generated from it, which contain example tokens. See isSecretScanExempt.
  if (isSecretScanExempt(file)) continue;
  const diff = git('diff', '--cached', '-U0', '--no-color', '--', file);
  const added = diff
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .map((line) => line.slice(1))
    .join('\n');
  const findings = findSecrets(added, root);
  if (findings.length) fail(`${file}: possible ${findings.join(', ')}.`);
}

// 3. Lint and format-check staged files. This checks working-tree content, so stage what you lint.
const run = (bin, args) =>
  spawnSync(process.execPath, [path.join(root, bin), ...args], { cwd: root, stdio: 'inherit' });

const lintable = staged.filter((file) => /\.(c|m)?(t|j)s$/.test(file));
const formattable = staged.filter((file) => /\.(c|m)?(t|j)s$|\.(json|md|ya?ml)$/.test(file));

if (!existsSync(path.join(root, 'node_modules', 'eslint'))) {
  fail('node_modules missing. Run npm ci.');
} else {
  if (lintable.length) {
    const eslint = run('node_modules/eslint/bin/eslint.js', [
      '--max-warnings=0',
      '--no-warn-ignored',
      ...lintable,
    ]);
    if (eslint.status !== 0) fail('ESLint failed.');
  }
  if (formattable.length) {
    const prettier = run('node_modules/prettier/bin/prettier.cjs', [
      '--check',
      '--ignore-unknown',
      ...formattable,
    ]);
    if (prettier.status !== 0) fail('Prettier check failed. Run npm run format.');
  }
}

process.exit(failed ? 1 : 0);
