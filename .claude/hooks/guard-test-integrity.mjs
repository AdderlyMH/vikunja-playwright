// Claude Code PreToolUse hook: keep the test suite honest.
// - Edit/Write/MultiEdit under tests/: block added `.only(`, and block added `test.skip(`,
//   `test.fixme(` or `test.fail(` (also `test.describe.*`) unless the same line or the line above
//   carries `finding(`, an `F-0NN` id or a `// reason:` comment.
// - Bash/PowerShell: block snapshot updates (`--update-snapshots`, or `-u` on a Playwright run).
// Exit 2 blocks the tool call, and stderr is shown to Claude.
// Rules: scripts/lib/test-integrity.mjs (shared with `npm run check:tests`, pre-commit and CI).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addedLineIndexes,
  findViolations,
  isSnapshotUpdateCommand,
  isTestPath,
  toLines,
} from '../../scripts/lib/test-integrity.mjs';

const projectDir =
  process.env.CLAUDE_PROJECT_DIR ??
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function block(reason) {
  process.stderr.write(`Blocked by guard-test-integrity hook: ${reason}\n`);
  process.exit(2);
}

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let event;
try {
  event = JSON.parse(raw);
} catch {
  process.exit(0); // Not our input format. Do not break the session.
}

const tool = event.tool_name ?? '';
const input = event.tool_input ?? {};

if (tool === 'Bash' || tool === 'PowerShell') {
  if (isSnapshotUpdateCommand(input.command ?? '')) {
    block(
      'snapshot updates are not allowed from Claude. Fix the test or the app; ask the user to update snapshots.',
    );
  }
  process.exit(0);
}

if (tool !== 'Edit' && tool !== 'Write' && tool !== 'MultiEdit') process.exit(0);

const filePath = input.file_path;
if (typeof filePath !== 'string' || !filePath) process.exit(0);
const absolute = path.resolve(projectDir, filePath);
const relative = path.relative(projectDir, absolute).replaceAll('\\', '/');
if (!isTestPath(relative)) process.exit(0);

const before = existsSync(absolute) ? readFileSync(absolute, 'utf8') : '';

/** Applies one replacement like the Edit tool. Unknown old text: check the new text on its own. */
function applyEdit(text, edit) {
  const oldString = typeof edit?.old_string === 'string' ? edit.old_string : '';
  const newString = typeof edit?.new_string === 'string' ? edit.new_string : '';
  if (!oldString || !text.includes(oldString)) return { text, orphan: newString };
  const next = edit.replace_all
    ? text.split(oldString).join(newString)
    : text.replace(oldString, () => newString);
  return { text: next, orphan: '' };
}

let after = before;
const orphans = [];
if (tool === 'Write') {
  after = typeof input.content === 'string' ? input.content : '';
} else {
  const edits = tool === 'MultiEdit' ? (Array.isArray(input.edits) ? input.edits : []) : [input];
  for (const edit of edits) {
    const result = applyEdit(after, edit);
    after = result.text;
    if (result.orphan) orphans.push(result.orphan);
  }
}

const afterLines = toLines(after);
const violations = findViolations(afterLines, addedLineIndexes(toLines(before), afterLines));
for (const orphan of orphans) violations.push(...findViolations(toLines(orphan)));

const first = violations[0];
if (first) block(`${relative}:${first.line}: ${first.message}`);

process.exit(0);
