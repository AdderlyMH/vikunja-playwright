// Claude Code PreToolUse hook: block access to secret files and writes or commands containing secrets.
// Exit 2 blocks the tool call, and stderr is shown to Claude.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  commandTouchesSecretFile,
  findSecrets,
  isSecretPath,
  isSecretScanExempt,
} from '../../scripts/lib/secret-patterns.mjs';

const projectDir =
  process.env.CLAUDE_PROJECT_DIR ??
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function block(reason) {
  process.stderr.write(`Blocked by guard-secrets hook: ${reason}\n`);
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

const filePath = input.file_path ?? input.notebook_path;
if (filePath && isSecretPath(filePath)) {
  block(
    `${path.basename(filePath)} is a secret file. Use .env.example and src/config/env.ts instead.`,
  );
}

if (tool === 'Bash' || tool === 'PowerShell') {
  const command = String(input.command ?? '');
  if (commandTouchesSecretFile(command)) {
    block('the command references a .env file. Scripts load it through src/config/env.ts.');
  }
  const findings = findSecrets(command, projectDir);
  if (findings.length) block(`the command contains ${findings.join(', ')}.`);
}

const written = [
  input.content,
  input.new_string,
  input.new_source,
  ...(Array.isArray(input.edits) ? input.edits.map((edit) => edit?.new_string) : []),
]
  .filter((part) => typeof part === 'string')
  .join('\n');

// openapi/*.json: generated public spec from our own test container, which contains example
// tokens in its descriptions. Only the content scan is skipped. See isSecretScanExempt.
const relativeTarget = filePath
  ? path.relative(projectDir, path.resolve(projectDir, filePath))
  : '';
const findings = isSecretScanExempt(relativeTarget) ? [] : findSecrets(written, projectDir);
if (findings.length) {
  block(
    `the new content contains ${findings.join(', ')}. Read it from env instead of hard-coding it.`,
  );
}

process.exit(0);
