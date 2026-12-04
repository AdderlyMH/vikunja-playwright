/**
 * Shared helpers for the finding reproductions in scripts/repro/ (see docs/findings.md).
 * Raw fetch against the v2 API, no Playwright. Every script registers its own throwaway user with a
 * random password; nothing is hard-coded. Passwords and tokens are redacted in the printed output.
 *
 * Run one with: node scripts/repro/f-001.ts
 */
import { randomBytes } from 'node:crypto';
import { env } from '../../src/config/env.ts';

export interface Reply {
  status: number;
  contentType: string | null;
  headers: Headers;
  body: unknown;
}

export interface CallOptions {
  token?: string;
  body?: unknown;
  contentType?: 'application/json' | 'application/merge-patch+json';
  /** Do not print this exchange (setup calls). */
  quiet?: boolean;
}

const REDACTED = new Set(['password', 'token']);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        REDACTED.has(key) ? '<redacted>' : redact(inner),
      ]),
    );
  }
  return value;
}

function show(value: unknown): string {
  if (value === undefined) return '(empty body)';
  const text = JSON.stringify(redact(value));
  return text.length > 700 ? `${text.slice(0, 700)}…` : text;
}

/** Reads a property of an unknown JSON value without casting. */
export function get(value: unknown, ...keys: (string | number)[]): unknown {
  let current: unknown = value;
  for (const key of keys) {
    if (current === null || typeof current !== 'object') return undefined;
    const next: unknown = Reflect.get(current, key);
    current = next;
  }
  return current;
}

export async function call(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<Reply> {
  const headers: Record<string, string> = {};
  if (options.token !== undefined) headers['Authorization'] = `Bearer ${options.token}`;
  if (options.body !== undefined)
    headers['Content-Type'] = options.contentType ?? 'application/json';
  const response = await fetch(`${env.apiV2Url}${path}`, {
    method,
    headers,
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let body: unknown = text === '' ? undefined : text;
  try {
    const parsed: unknown = JSON.parse(text);
    body = parsed;
  } catch {
    // Not JSON: keep the text.
  }
  const reply = {
    status: response.status,
    contentType: response.headers.get('content-type'),
    headers: response.headers,
    body,
  };
  if (options.quiet !== true) {
    const sent = options.body === undefined ? '' : ` ${show(options.body)}`;
    console.log(`> ${method} /api/v2${path}${sent}`);
    console.log(
      `< ${String(reply.status)} ${reply.contentType ?? '(no content-type)'} ${show(body)}`,
    );
  }
  return reply;
}

export function unique(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString('hex')}`;
}

export function randomPassword(): string {
  return randomBytes(24).toString('base64url');
}

export interface ThrowawayUser {
  username: string;
  password: string;
  token: string;
  id: number;
}

/** Registers and logs in a fresh user. Fails loudly if either step does not succeed. */
export async function newUser(prefix = 'repro'): Promise<ThrowawayUser> {
  const username = unique(prefix);
  const password = randomPassword();
  const registered = await call('POST', '/register', {
    body: { username, password, email: `${username}@example.test` },
    quiet: true,
  });
  const login = await call('POST', '/login', { body: { username, password }, quiet: true });
  const id = get(registered.body, 'id');
  const token = get(login.body, 'token');
  if (
    registered.status !== 201 ||
    login.status !== 200 ||
    typeof id !== 'number' ||
    typeof token !== 'string'
  ) {
    throw new Error(
      `Setup failed: register ${String(registered.status)}, login ${String(login.status)}. Is the stack up?`,
    );
  }
  return { username, password, token, id };
}

/** Creates a resource during setup and returns its numeric id. */
export async function createId(path: string, token: string, body: unknown): Promise<number> {
  const reply = await call('POST', path, { token, body, quiet: true });
  const id = get(reply.body, 'id');
  if (reply.status !== 201 || typeof id !== 'number') {
    throw new Error(`Setup failed: POST ${path} returned ${String(reply.status)}`);
  }
  return id;
}

export function tally(statuses: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const status of statuses) counts.set(status, (counts.get(status) ?? 0) + 1);
  return [...counts.entries()]
    .map(([status, count]) => `${String(status)}×${String(count)}`)
    .join(' ');
}

/** Prints the final line every repro ends with. */
export function result(id: string, reproduced: boolean, detail: string): void {
  console.log(`\n${id}: ${reproduced ? 'REPRODUCED' : 'NOT REPRODUCED'} (${detail})`);
}
