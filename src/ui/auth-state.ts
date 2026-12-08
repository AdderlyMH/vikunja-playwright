/**
 * Browser auth state for UI tests, written by the `setup` project (tests/setup/auth.setup.ts).
 *
 * How the Vikunja 2.8.0 frontend authenticates (inspected 2026-12-03, see CLAUDE.md "UI test layer"):
 * - `localStorage.token`: a JWT that lives 600 s, with or without `long_token`.
 * - `vikunja_refresh_token`: an httpOnly cookie, one per path (`/api/v1/user/token/refresh` and
 *   `/api/v2/user/token/refresh`), 3 days, or 30 days with `long_token: true` ("Stay logged in").
 *   It rotates on every refresh and is single-use: reusing it returns 401 (code 16002).
 * - The frontend calls `POST /api/v2/user/token/refresh` on load and stays logged in when that fails
 *   while the JWT is still valid. With an expired JWT it tries the refresh first and goes to /login
 *   only if the refresh fails (checked 2026-12-07).
 *
 * Everything under `.auth/` is gitignored. The users are random and wiped by the next run's reset.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BrowserContextOptions } from '@playwright/test';

export type UiRole = 'owner' | 'member';
export const UI_ROLES = ['owner', 'member'] as const satisfies readonly UiRole[];

/** Absolute so the config, the setup project and fixtures agree regardless of the working directory. */
export const AUTH_DIR = fileURLToPath(new URL('../../.auth/', import.meta.url));

export function storageStatePath(role: UiRole): string {
  return `${AUTH_DIR}${role}.json`;
}

export const UI_USERS_PATH = `${AUTH_DIR}users.json`;

export interface UiUser {
  readonly id: number;
  readonly username: string;
  /** Random per run (randomPassword()). Lets worker fixtures log in fresh instead of reusing a 600 s JWT. */
  readonly password: string;
}

export type UiUsers = Readonly<Record<UiRole, UiUser>>;

export function readUiUsers(): UiUsers {
  try {
    return JSON.parse(readFileSync(UI_USERS_PATH, 'utf8')) as UiUsers;
  } catch (error) {
    throw new Error(
      `${UI_USERS_PATH} is missing or unreadable. It is written by the "setup" project, which the ` +
        '"chromium" project depends on. Run UI tests with --project=chromium (not --no-deps).',
      { cause: error },
    );
  }
}

/**
 * An unsigned, JWT-shaped token for `userId` whose `exp` lies `secondsAgo` in the past. The frontend
 * only decodes the token to read `exp` (it never verifies the signature), so in localStorage this
 * makes it treat the session as expired and call `POST /user/token/refresh` first (checked
 * 2026-12-07). The API rejects it with 401, which is fine: it is never meant to reach the API.
 */
export function expiredJwt(userId: number, secondsAgo = 3600): string {
  const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) - secondsAgo;
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ id: userId, exp, type: 1 })}.${part({ unsigned: true })}`;
}

export type StorageState = Exclude<BrowserContextOptions['storageState'], string | undefined>;
type Cookie = StorageState['cookies'][number];

/** A storage state the frontend accepts: the JWT in localStorage plus the refresh-token cookies. */
export function buildStorageState(origin: string, token: string, cookies: Cookie[]): StorageState {
  return { cookies, origins: [{ origin, localStorage: [{ name: 'token', value: token }] }] };
}
