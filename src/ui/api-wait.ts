import type { Locator, Page, Response } from '@playwright/test';

/**
 * Runs `action` and resolves only after the API request it sends has answered with a 2xx status.
 * The wait is registered before the action starts (it is created first inside `Promise.all`), so a
 * fast response cannot be missed. Matches on method and URL pathname only, never on a full URL or
 * a query string. A non-2xx answer throws with the method, path and status, instead of hanging
 * until the test timeout.
 *
 * Use it for UI actions that save something, so the next step (a reload, a navigation, another
 * edit) cannot race the save: the task view re-renders when a save lands, which closed an open
 * Due Date dialog in one run (2026-12-06).
 */
export async function untilSaved(
  page: Page,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: RegExp,
  action: () => Promise<void>,
): Promise<Response> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === method && path.test(new URL(candidate.url()).pathname),
    ),
    action(),
  ]);
  if (!response.ok()) {
    throw new Error(
      `${method} ${new URL(response.url()).pathname} answered ${String(response.status())}`,
    );
  }
  return response;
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

/** `PATCH /api/v2/tasks/{id}`: every task edit in the 2.8.0 UI (checked 2026-12-06). */
export const TASK_PATCH = /^\/api\/v2\/tasks\/\d+$/;
/** `POST /api/v2/projects/{id}/tasks/bulk`: the List view's "Add a task…" (checked 2026-12-06). */
export const TASK_BULK_CREATE = /^\/api\/v2\/projects\/\d+\/tasks\/bulk$/;
/** `PUT .../buckets/{id}/tasks`: a Kanban move (checked 2026-12-03). */
export const BUCKET_TASKS_PUT = /\/buckets\/\d+\/tasks$/;
