/**
 * HAR record and replay for the mocked tests (CLAUDE.md "Mocked tests"). A HAR of the API holds bearer
 * JWTs, the refresh-token cookie and a `Set-Cookie` with a new 30-day refresh token, so:
 * - files go to `.cache/har/` (gitignored, not uploaded by CI), never to `test-results/`;
 * - the test that records one deletes it in a `finally`;
 * - never commit one (pre-commit's JWT pattern would flag it anyway).
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page, Request } from '@playwright/test';

/** Absolute, so it does not depend on the working directory. */
export const HAR_DIR = fileURLToPath(new URL('../../.cache/har/', import.meta.url));

/** Only API v2 traffic is recorded and replayed; the frontend assets come from the container. */
const API_V2 = /\/api\/v2\//;
const API_V2_PREFIX = '/api/v2/';
/** The app opens this websocket on every page; a HAR keeps only its 101 handshake. */
const API_WEBSOCKET = /\/api\/v2\/ws/;

/** A path under `.cache/har/` for `name` (make it unique per test), creating the folder. */
export function harFile(name: string): string {
  mkdirSync(HAR_DIR, { recursive: true });
  return `${HAR_DIR}${name}.har`;
}

/**
 * Records every API v2 response of `page` into `path` (bodies embedded). The file is written when the
 * page's context closes, so close it before replaying.
 */
export async function recordApiHar(page: Page, path: string): Promise<void> {
  await page.routeFromHAR(path, {
    url: API_V2,
    update: true,
    updateContent: 'embed',
    updateMode: 'minimal',
  });
}

export interface HarReplay {
  /** API requests that were not in the HAR and were aborted (method and URL pathname). */
  aborted(): { method: string; path: string }[];
}

/**
 * Serves every API v2 request of `page` from `path` and aborts any request that is not in it, so the
 * live backend is never reached. The websocket gets a stub that never connects to the server.
 */
export async function replayApiHar(page: Page, path: string): Promise<HarReplay> {
  await page.routeFromHAR(path, { url: API_V2, notFound: 'abort' });
  await page.routeWebSocket(API_WEBSOCKET, () => {
    // No server connection and no messages: the app keeps its socket open and idle.
  });
  const aborted: { method: string; path: string }[] = [];
  page.on('requestfailed', (request: Request) => {
    if (request.url().includes(API_V2_PREFIX)) {
      aborted.push({ method: request.method(), path: new URL(request.url()).pathname });
    }
  });
  return { aborted: () => [...aborted] };
}
