// `npm run check:tests`: scan test files for `.only(` and unexplained `test.skip/fixme/fail(`.
// No arguments: every file under tests/. With arguments: only those paths that are under tests/
// (used by the pre-commit hook for staged files). Exit 1 when a violation is found.
// This is the enforcement for files written by the Playwright MCP tools, which bypass the edit hooks.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations, isTestPath, toLines } from './lib/test-integrity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCANNED = /\.(c|m)?(t|j)sx?$/;

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && SCANNED.test(entry.name) ? [full] : [];
  });
}

const args = process.argv.slice(2);
const files = args.length
  ? args
      .map((file) => path.resolve(root, file))
      .filter((file) => isTestPath(path.relative(root, file)) && SCANNED.test(file))
      .filter((file) => existsSync(file))
  : walk(path.join(root, 'tests'));

let count = 0;
for (const file of files) {
  const relative = path.relative(root, file).replaceAll('\\', '/');
  for (const { line, message } of findViolations(toLines(readFileSync(file, 'utf8')))) {
    console.error(`${relative}:${line}: ${message}`);
    count += 1;
  }
}

if (count) {
  console.error(`check:tests: ${count} violation(s) in ${files.length} scanned file(s).`);
  process.exit(1);
}
console.log(`check:tests: ${files.length} file(s) clean.`);
