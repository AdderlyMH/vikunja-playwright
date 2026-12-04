import { randomBytes } from 'node:crypto';

/** `prefix-<12 hex chars>`: unique across workers and repeated runs. */
export function uniqueName(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString('hex')}`;
}

/** 32 random URL-safe characters (the spec allows 8 to 72). Never hard-code a password. */
export function randomPassword(): string {
  return randomBytes(24).toString('base64url');
}
