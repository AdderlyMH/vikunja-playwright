import type { Locator, Page, Request, Response } from '@playwright/test';

export type SaveMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * What a save request is expected to get: an exact HTTP status, or no response at all because the
 * request failed at the network level (`route.abort()`, offline).
 */
export type ExpectedAnswer = { status: number } | 'aborted';

/**
 * Options for page-object actions that save. Default: the save must succeed (2xx) and the action
 * also waits for its "applied" gate. With `expect` (mocked failure tests only) the action waits for
 * exactly that answer and skips the "applied" gate, because a failed save is never applied.
 */
export interface SaveOptions {
  expect?: ExpectedAnswer;
}

type Answer = { kind: 'response'; response: Response } | { kind: 'failed'; request: Request };

const describePath = (method: string, url: string): string => `${method} ${new URL(url).pathname}`;

/**
 * Runs `action` and resolves with the first answer to the request it sends: a response (any status)
 * or a network-level failure. Both waits are registered before the action starts. Matches on method
 * and URL pathname only. Times out like `page.waitForResponse` (the context's default timeout).
 */
async function waitForAnswer(
  page: Page,
  method: SaveMethod,
  path: RegExp,
  action: () => Promise<void>,
): Promise<Answer> {
  const matches = (request: Request): boolean =>
    request.method() === method && path.test(new URL(request.url()).pathname);
  const responded = page
    .waitForResponse((candidate) => matches(candidate.request()))
    .then((response): Answer => ({ kind: 'response', response }));
  const failed = page
    .waitForEvent('requestfailed', { predicate: matches })
    .then((request): Answer => ({ kind: 'failed', request }));
  // The losing wait stays registered until its timeout; keep its rejection from going unhandled.
  responded.catch(() => undefined);
  failed.catch(() => undefined);
  const [answer] = await Promise.all([Promise.race([responded, failed]), action()]);
  return answer;
}

/**
 * Runs `action` and resolves only after the API request it sends has answered with a 2xx status.
 * The wait is registered before the action starts, so a fast response cannot be missed. Matches on
 * method and URL pathname only, never on a full URL or a query string. A non-2xx answer throws with
 * the method, path and status, instead of hanging until the test timeout; so does a request that
 * fails at the network level (before untilAnswered() existed, that one waited for the timeout).
 *
 * Use it for UI actions that save something, so the next step (a reload, a navigation, another
 * edit) cannot race the save: the task view re-renders when a save lands, which closed an open
 * Due Date dialog in one run (2026-12-06).
 */
export async function untilSaved(
  page: Page,
  method: SaveMethod,
  path: RegExp,
  action: () => Promise<void>,
): Promise<Response> {
  const answer = await waitForAnswer(page, method, path, action);
  if (answer.kind === 'failed') {
    throw new Error(
      `${describePath(method, answer.request.url())} failed: ${answer.request.failure()?.errorText ?? 'unknown error'}`,
    );
  }
  if (!answer.response.ok()) {
    throw new Error(
      `${describePath(method, answer.response.url())} answered ${String(answer.response.status())}`,
    );
  }
  return answer.response;
}

/**
 * Like `untilSaved`, but for a save that is expected to fail in a mocked test: resolves only if the
 * request gets exactly `expected` (that status, or a network-level failure for `'aborted'`), and
 * throws on any other answer. So a mock that never matched (the real backend answered 200) fails the
 * test here instead of passing silently. Returns the response, or null for `'aborted'`.
 */
export async function untilAnswered(
  page: Page,
  method: SaveMethod,
  path: RegExp,
  action: () => Promise<void>,
  expected: ExpectedAnswer,
): Promise<Response | null> {
  const answer = await waitForAnswer(page, method, path, action);
  const wanted =
    expected === 'aborted' ? 'a network-level failure' : `HTTP ${String(expected.status)}`;
  if (answer.kind === 'failed') {
    if (expected === 'aborted') return null;
    throw new Error(
      `${describePath(method, answer.request.url())} failed (${answer.request.failure()?.errorText ?? 'unknown error'}), expected ${wanted}`,
    );
  }
  const status = answer.response.status();
  if (expected !== 'aborted' && status === expected.status) return answer.response;
  throw new Error(
    `${describePath(method, answer.response.url())} answered ${String(status)}, expected ${wanted} (is the mock matching?)`,
  );
}

let shownWatchers = 0;

/**
 * Runs `action` and resolves only after a node whose text contains `text` has been added inside
 * `scope`. The watcher (a MutationObserver on the scope's element) is armed in the page before the
 * action starts, so a short-lived indicator counts even if it is gone again before this function
 * checks: the task view's "Saved!" stays about 2 s, the success toast about 4 s (2026-12-07).
 *
 * Use it as a "the app has applied the save" gate. A 2xx response is not enough: the app updates
 * its in-memory task only after it has processed the response, and the next save sends that whole
 * copy, so a save sent in between undoes the previous one (docs/findings.md F-015).
 *
 * Throws at once if `scope` already shows `text`: the app does not add a second success toast
 * while one is shown (checked 2026-12-07), so the gate could never fire.
 */
export async function untilShown<T>(
  scope: Locator,
  text: string,
  action: () => Promise<T>,
): Promise<T> {
  const flag = `__vikunjaE2eShown${String(++shownWatchers)}`;
  const alreadyShown = await scope.evaluate(
    (element, { flag: name, text: wanted }) => {
      if (element.textContent.includes(wanted)) return true;
      const state = window as unknown as Record<string, boolean>;
      state[name] = false;
      const observer = new MutationObserver((records) => {
        const added = records.some((record) =>
          [...record.addedNodes].some((node) => node.textContent?.includes(wanted) === true),
        );
        if (added) {
          state[name] = true;
          observer.disconnect();
        }
      });
      observer.observe(element, { childList: true, subtree: true });
      return false;
    },
    { flag, text },
  );
  if (alreadyShown) {
    throw new Error(`untilShown: "${text}" is already shown, so a new one cannot be detected`);
  }
  const result = await action();
  await scope
    .page()
    .waitForFunction((name) => (window as unknown as Record<string, boolean>)[name], flag);
  return result;
}

/**
 * The global toast after a task save from a sidebar control (priority, due date). Shown about 4 s;
 * a second save while it is shown adds no new toast (2026-12-07).
 */
export const TASK_SAVED_TOAST = 'The task was saved successfully.';
/** The inline indicator added to a section title after a description save, about 2 s (2026-12-07). */
export const SAVED_INDICATOR = 'Saved!';

/** `GET /api/v2/projects/{id}/views/{view}/tasks`: the tasks of a project view (List, Table, …). */
export const VIEW_TASKS = /^\/api\/v2\/projects\/\d+\/views\/\d+\/tasks$/;
/** `PATCH /api/v2/tasks/{id}`: every task edit in the 2.8.0 UI (checked 2026-12-06). */
export const TASK_PATCH = /^\/api\/v2\/tasks\/\d+$/;
/** `POST /api/v2/projects/{id}/tasks/bulk`: the List view's "Add a task…" (checked 2026-12-06). */
export const TASK_BULK_CREATE = /^\/api\/v2\/projects\/\d+\/tasks\/bulk$/;
/** `PUT .../buckets/{id}/tasks`: a Kanban move (checked 2026-12-03). */
export const BUCKET_TASKS_PUT = /\/buckets\/\d+\/tasks$/;
