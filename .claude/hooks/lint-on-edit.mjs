// Claude Code PostToolUse hook: format and lint the file Claude just wrote.
// Exit 2 sends the remaining ESLint errors back to Claude so it fixes them.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectDir =
  process.env.CLAUDE_PROJECT_DIR ??
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const LINTABLE = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']);
const FORMATTABLE = new Set([...LINTABLE, '.json', '.md', '.yml', '.yaml']);

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let filePath;
try {
  filePath = JSON.parse(raw).tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!filePath) process.exit(0);

const absolute = path.resolve(projectDir, filePath);
const relative = path.relative(projectDir, absolute);
const ext = path.extname(absolute).toLowerCase();
if (
  relative.startsWith('..') ||
  path.isAbsolute(relative) ||
  relative.split(path.sep).includes('node_modules') ||
  !FORMATTABLE.has(ext) ||
  !existsSync(absolute)
) {
  process.exit(0);
}

const eslintBin = path.join(projectDir, 'node_modules', 'eslint', 'bin', 'eslint.js');
const prettierBin = path.join(projectDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
if (!existsSync(eslintBin) || !existsSync(prettierBin)) {
  process.stderr.write('lint-on-edit: dependencies missing. Run npm ci.\n');
  process.exit(0);
}

// Run node binaries directly with process.execPath (no shell), so this behaves the same on Windows and Linux.
const run = (bin, args) =>
  spawnSync(process.execPath, [bin, ...args], { cwd: projectDir, encoding: 'utf8' });

run(prettierBin, ['--write', '--log-level', 'warn', '--ignore-unknown', relative]);

if (LINTABLE.has(ext)) {
  const result = run(eslintBin, ['--fix', '--max-warnings=0', '--no-warn-ignored', relative]);
  if (result.status !== 0) {
    process.stderr.write(`ESLint found problems in ${relative}:\n${result.stdout}${result.stderr}`);
    process.exit(2);
  }
}

process.exit(0);
