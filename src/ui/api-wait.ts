import type { Page, Response } from '@playwright/test';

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

/** `PATCH /api/v2/tasks/{id}`: every task edit in the 2.8.0 UI (checked 2026-12-06). */
export const TASK_PATCH = /^\/api\/v2\/tasks\/\d+$/;
/** `POST /api/v2/projects/{id}/tasks/bulk`: the List view's "Add a task…" (checked 2026-12-06). */
export const TASK_BULK_CREATE = /^\/api\/v2\/projects\/\d+\/tasks\/bulk$/;
/** `PUT .../buckets/{id}/tasks`: a Kanban move (checked 2026-12-03). */
export const BUCKET_TASKS_PUT = /\/buckets\/\d+\/tasks$/;
