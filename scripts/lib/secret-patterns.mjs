// Shared secret detection for the Claude Code hook and the git pre-commit hook.
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Files that must never be read, written or committed. `.env.example` is allowed. */
export function isSecretPath(filePath) {
  const base = path.basename(String(filePath)).toLowerCase();
  if (base === '.env.example') return false;
  return (
    base === '.env' ||
    base.startsWith('.env.') ||
    base.endsWith('.pem') ||
    base.endsWith('.key') ||
    base.startsWith('id_rsa') ||
    base.startsWith('id_ed25519')
  );
}

/** Matches a reference to a .env file (not .env.example) inside a shell command. */
const ENV_FILE_IN_COMMAND = /(^|[\s'"`/\\=<>|;(])\.env(?!\.example\b)(\.[\w-]+)?(?=$|[\s'"`|;)>])/;

export function commandTouchesSecretFile(command) {
  return ENV_FILE_IN_COMMAND.test(String(command));
}

/**
 * Files skipped by the content scan only (secret-file checks still apply).
 * openapi/*.json is a generated public API spec that `npm run spec:fetch` pulls from our own local
 * test container. Its descriptions contain example tokens, e.g. the public jwt.io sample JWT in
 * components.schemas.LinkShareToken. The patterns themselves are not loosened for any other file.
 * src/api/generated/schema.d.ts is generated from that spec by `npm run spec:types` and copies its
 * examples into JSDoc `@example` tags, including the same jwt.io sample.
 * `relativePath` is relative to the repo root. Both / and \ separators are accepted.
 */
export function isSecretScanExempt(relativePath) {
  const normalized = String(relativePath).replaceAll('\\', '/');
  return (
    /^openapi\/[^/]+\.json$/.test(normalized) || normalized === 'src/api/generated/schema.d.ts'
  );
}

const PATTERNS = [
  { name: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/ },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{50,}\b/ },
  { name: 'AWS access key id', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'OpenAI-style API key', re: /\bsk-(proj-)?[A-Za-z0-9]{32,}\b/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  {
    name: 'hard-coded secret assignment',
    re: /\b[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY)[A-Z0-9_]*\s*[:=]\s*['"]?(?!replace-me)[A-Za-z0-9_\-/+=]{20,}/,
  },
];

/** Values currently set in .env, so they can never leak into code, commands or commits. */
function loadEnvValues(projectDir) {
  try {
    const text = readFileSync(path.join(projectDir, '.env'), 'utf8');
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) =>
        line
          .slice(line.indexOf('=') + 1)
          .trim()
          .replace(/^['"]|['"]$/g, ''),
      )
      .filter(
        (value) =>
          value.length >= 12 && !value.startsWith('replace-me') && !/^https?:\/\//.test(value),
      );
  } catch {
    return [];
  }
}

/** Returns a list of human-readable findings (empty when clean). Never echoes the secret. */
export function findSecrets(text, projectDir = process.cwd()) {
  const content = String(text ?? '');
  if (!content) return [];
  const findings = PATTERNS.filter(({ re }) => re.test(content)).map(({ name }) => name);
  if (loadEnvValues(projectDir).some((value) => content.includes(value))) {
    findings.push('a value copied from .env');
  }
  return findings;
}
