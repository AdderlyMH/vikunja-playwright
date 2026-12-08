// Shared test-integrity rules for the Claude Code hook, `npm run check:tests`, the git pre-commit
// hook and CI. Files written by the Playwright MCP tools (planner_save_plan, generator_write_test)
// bypass the edit hooks, so the scan is the enforcement for them.

/** A focused test or suite: `test.only(`, `test.describe.only(`, `it.only(`, ... */
export const ONLY = /\.only\(/;
/** `test.skip(`, `test.fixme(`, `test.fail(`, also on `test.describe`. */
export const SKIP_LIKE = /\btest(\.describe)?\.(skip|fixme|fail)\(/;
/** A justification: `finding(`, an `F-0NN` id from docs/findings.md, or a `// reason:` comment. */
export const JUSTIFIED = /finding\(|\bF-0\d\d\b|\/\/\s*reason:/;

// `test:visual:update` is the npm alias for `scripts/visual-docker.mjs --update-snapshots`.
const UPDATE_SNAPSHOTS = /--update-snapshots\b|\btest:visual:update\b/;
const SHORT_U = /(^|\s)-u(?=\s|=|$)/;
const PLAYWRIGHT_RUN = /\bplaywright\b|\bnpm\s+(test|t)\b|\bnpm\s+run\s+test/;

/** Test files live under tests/. `relativePath` is relative to the repo root; / and \ both work. */
export function isTestPath(relativePath) {
  return String(relativePath).replaceAll('\\', '/').startsWith('tests/');
}

/**
 * `--update-snapshots` or `test:visual:update` anywhere, or a standalone `-u` on a command that runs
 * Playwright.
 */
export function isSnapshotUpdateCommand(command) {
  const text = String(command);
  return UPDATE_SNAPSHOTS.test(text) || (PLAYWRIGHT_RUN.test(text) && SHORT_U.test(text));
}

export function toLines(text) {
  return String(text).split(/\r?\n/);
}

/** Indexes of lines in `afterLines` that are not in `beforeLines` (multiset difference). */
export function addedLineIndexes(beforeLines, afterLines) {
  const remaining = new Map();
  for (const line of beforeLines) remaining.set(line, (remaining.get(line) ?? 0) + 1);
  const added = [];
  afterLines.forEach((line, index) => {
    const count = remaining.get(line) ?? 0;
    if (count > 0) remaining.set(line, count - 1);
    else added.push(index);
  });
  return added;
}

/**
 * Checks the given line indexes of `lines`. Returns `{ line, message }` objects (1-based line),
 * empty when clean. The line above is always taken from `lines`.
 */
export function findViolations(lines, indexes = lines.map((_, index) => index)) {
  const violations = [];
  for (const index of indexes) {
    const line = lines[index] ?? '';
    const above = index > 0 ? (lines[index - 1] ?? '') : '';
    if (ONLY.test(line)) {
      violations.push({
        line: index + 1,
        message: '`.only(` focuses tests and must never be committed.',
      });
    }
    if (SKIP_LIKE.test(line) && !JUSTIFIED.test(line) && !JUSTIFIED.test(above)) {
      violations.push({
        line: index + 1,
        message:
          "unexplained skip/fixme/fail. Put finding('F-0NN'), an F-0NN id or a `// reason:` " +
          'comment on the same line or the line above.',
      });
    }
  }
  return violations;
}
