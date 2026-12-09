/**
 * Route helpers for the mocked UI tests (project `mocked`, tag `@mocked`, `tests/ui/mocked/`). The
 * Vikunja frontend is the real one; only API responses are altered with `page.route`.
 *
 * Get them through the `mocks` fixture (src/fixtures/index.ts), which removes every route and turns
 * offline mode off in teardown, so nothing is left routed after a test. Rules:
 * - Always assert `calls()`: a mock that never matched must fail the test, not pass it.
 * - Pair a forced failure with `{ expect }` on the page-object action (`untilAnswered()`), which
 *   throws if the request got any other answer, e.g. a real 200 from the backend.
 * - Mocked failures are forced conditions. They show how the UI handles an answer, not that the
 *   server ever sends it (a natural 500 could not be produced on the Postgres stack).
 *
 * Error bodies are the real shapes (CLAUDE.md "API", docs/findings.md F-001, F-009, F-010).
 */
import type { APIResponse, BrowserContext, Page, Request, Route } from '@playwright/test';
import type { Problem } from '../api/contracts.ts';
import { TASK_BULK_CREATE, TASK_PATCH, VIEW_TASKS } from './api-wait.ts';

export type RouteMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** One API operation: its method and a regex on the URL pathname (never the query string). */
export interface ApiRoute {
  readonly method: RouteMethod;
  readonly path: RegExp;
  /** Label in `Mocks.sequence()`; defaults to "METHOD /path-regex/". */
  readonly name?: string;
}

/** Re-exported for the mocked tests; defined next to the other API paths in api-wait.ts. */
export { VIEW_TASKS };
/** `POST /api/v2/user/token/refresh`: called on every load and after a 401 (checked 2026-12-07). */
export const TOKEN_REFRESH = /^\/api\/v2\/user\/token\/refresh$/;

/** The operations the mocked tests alter (checked against the 2.8.0 UI, 2026-12-07). */
export const API_ROUTES = {
  taskPatch: { method: 'PATCH', path: TASK_PATCH, name: 'taskPatch' },
  taskBulkCreate: { method: 'POST', path: TASK_BULK_CREATE, name: 'taskBulkCreate' },
  viewTasks: { method: 'GET', path: VIEW_TASKS, name: 'viewTasks' },
  tokenRefresh: { method: 'POST', path: TOKEN_REFRESH, name: 'tokenRefresh' },
} as const satisfies Record<string, ApiRoute>;

/** A response for `route.fulfill()`. */
export interface MockResponse {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
}

const PROBLEM_TITLES: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/**
 * A v2 error response: `application/problem+json` with the VikunjaErrorModel fields the API sends
 * (`title`, `status`, `detail`, and `code` where the API has one). The real bodies also carry a
 * `$schema` URL, which the app does not read, so it is left out.
 */
export function problem(
  status: 400 | 401 | 403 | 404 | 500 | 503,
  detail: string,
  code?: number,
): MockResponse {
  const body = {
    title: PROBLEM_TITLES[status] ?? 'Error',
    status,
    detail,
    ...(code !== undefined && { code }),
  } satisfies Problem;
  return { status, contentType: 'application/problem+json', body: JSON.stringify(body) };
}

/** The API's generic 500 (body as recorded in docs/findings.md F-009). */
export const SERVER_ERROR = problem(500, 'unexpected error occurred');

/** 403 on `PATCH /tasks/{id}` by a user without write access (captured 2026-12-07; F-010). */
export const FORBIDDEN = problem(403, "You don't have the permission to see this");

/**
 * 401 from `POST /user/token/refresh` with a spent (already rotated) refresh cookie: problem+json,
 * code 16002 (captured 2026-12-07). Without any cookie the API answers code 16005 "No refresh token
 * provided." instead.
 */
export const REFRESH_REJECTED = problem(401, 'Invalid or expired refresh token.', 16002);

/**
 * 200 from `POST /user/token/refresh` with a new JWT: the real body is `{ "$schema": …, "token": … }`
 * (seen in a HAR, 2026-12-07); the app reads only `token`.
 */
export function tokenResponse(token: string): MockResponse {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ token }) };
}

/** 401 from the auth middleware: `application/json` in the v1 shape, not problem+json (F-001). */
export const LEGACY_401: MockResponse = {
  status: 401,
  contentType: 'application/json',
  body: JSON.stringify({
    code: 11,
    message: 'missing, malformed, expired or otherwise invalid token provided',
  }),
};

export interface MockedRoute {
  /** How many requests of the route's method and path the mock handled. */
  calls(): number;
  /** Unroutes exactly this mock (it keeps its own matcher and handler). Safe to call twice. */
  remove(): Promise<void>;
}

export interface HeldRoute extends MockedRoute {
  /** Resolves with the first held request (registered before the action, so it cannot be missed). */
  arrived(): Promise<Request>;
  /** Sends every held request on to the real backend, and lets later ones through unheld. */
  release(): Promise<void>;
  /** Fails every held request at the network level, e.g. `'internetdisconnected'`. */
  abort(code: 'failed' | 'internetdisconnected'): Promise<void>;
}

export interface Mocks {
  /** Answers every matching request with `response` (a real error shape, see `problem()`). */
  failWith(route: ApiRoute, response: MockResponse): Promise<MockedRoute>;
  /** Answers every matching request with `response`, for forced successes (`tokenResponse()`). */
  answerWith(route: ApiRoute, response: MockResponse): Promise<MockedRoute>;
  /** Fails every matching request at the network level ("Failed to fetch" in the app). */
  abortWith(route: ApiRoute, code: 'failed' | 'internetdisconnected'): Promise<MockedRoute>;
  /**
   * Holds matching requests before they reach the backend until `release()` or `abort()`. Replaces
   * a sleep: assert the loading state while held, then release.
   */
  hold(route: ApiRoute): Promise<HeldRoute>;
  /**
   * Sends matching requests to the real backend at once, then holds the backend's **response** until
   * `release()`, which passes it to the page unchanged (`abort()` fails it instead). Unlike `hold()`,
   * the backend answers from its state at arrival, so a released response can be stale: use it to
   * deliver an old answer after a newer change. `arrived()` resolves once the first response is in
   * hand. Requests after `release()` go through unheld.
   */
  holdResponse(route: ApiRoute): Promise<HeldRoute>;
  /**
   * Holds every matching request for `ms`, then sends it to the real backend unchanged. Only for the
   * perf sanity test that proves a measurement reacts to a slow API (the timer lives in the route
   * handler, never in a test).
   */
  delay(route: ApiRoute, ms: number): Promise<MockedRoute>;
  /** Sends the request to the real backend and returns its page with no items (`items: []`). */
  emptyList(route?: ApiRoute): Promise<MockedRoute>;
  /** Puts the browser context offline; returns the function that goes back online. */
  goOffline(): Promise<() => Promise<void>>;
  /** Removes every route on the page, aborts held requests and goes back online (fixture teardown). */
  dispose(): Promise<void>;
  /**
   * Every request handled by any mock of this page, in arrival order, by route name. Use it to pin
   * an order exactly when a total is timing-dependent: the app refreshes once or twice on load
   * (2026-12-07), but exactly once after each 401.
   */
  sequence(): string[];
}

type Respond = (route: Route) => Promise<void>;

/** Builds the helpers for one page. Use the `mocks` fixture rather than calling this directly. */
export function createMocks(page: Page): Mocks {
  const context: BrowserContext = page.context();
  const disposers: (() => Promise<void>)[] = [];
  const handled: string[] = [];
  let offline = false;

  async function install(route: ApiRoute, respond: Respond): Promise<MockedRoute> {
    let calls = 0;
    let removed = false;
    const matcher = (url: URL): boolean => route.path.test(url.pathname);
    const handler = async (intercepted: Route): Promise<void> => {
      if (intercepted.request().method() !== route.method) {
        await intercepted.fallback();
        return;
      }
      calls++;
      handled.push(route.name ?? `${route.method} ${String(route.path)}`);
      await respond(intercepted);
    };
    await page.route(matcher, handler);
    const remove = async (): Promise<void> => {
      if (removed) return;
      removed = true;
      await page.unroute(matcher, handler);
    };
    disposers.push(remove);
    return { calls: () => calls, remove };
  }

  return {
    failWith: (route, response) => install(route, (intercepted) => intercepted.fulfill(response)),

    answerWith: (route, response) => install(route, (intercepted) => intercepted.fulfill(response)),

    abortWith: (route, code) => install(route, (intercepted) => intercepted.abort(code)),

    async hold(route) {
      const held: Route[] = [];
      let open = false;
      let signalArrived: (request: Request) => void = () => undefined;
      const firstArrival = new Promise<Request>((resolve) => {
        signalArrived = resolve;
      });
      const mocked = await install(route, async (intercepted) => {
        if (open) {
          await intercepted.fallback();
          return;
        }
        held.push(intercepted);
        signalArrived(intercepted.request());
      });
      const settle = async (each: (intercepted: Route) => Promise<void>): Promise<void> => {
        open = true;
        await Promise.all(held.splice(0).map(each));
      };
      disposers.push(() =>
        settle((intercepted) => intercepted.abort('aborted').catch(() => undefined)),
      );
      return {
        ...mocked,
        arrived: () => firstArrival,
        release: () => settle((intercepted) => intercepted.fallback()),
        abort: (code) => settle((intercepted) => intercepted.abort(code)),
      };
    },

    async holdResponse(route) {
      const held: { intercepted: Route; response: APIResponse }[] = [];
      let open = false;
      let signalArrived: (request: Request) => void = () => undefined;
      const firstArrival = new Promise<Request>((resolve) => {
        signalArrived = resolve;
      });
      const mocked = await install(route, async (intercepted) => {
        if (open) {
          await intercepted.fallback();
          return;
        }
        const response = await intercepted.fetch();
        held.push({ intercepted, response });
        signalArrived(intercepted.request());
      });
      const settle = async (
        each: (entry: { intercepted: Route; response: APIResponse }) => Promise<void>,
      ): Promise<void> => {
        open = true;
        await Promise.all(held.splice(0).map(each));
      };
      disposers.push(() =>
        settle(({ intercepted }) => intercepted.abort('aborted').catch(() => undefined)),
      );
      return {
        ...mocked,
        arrived: () => firstArrival,
        release: () => settle(({ intercepted, response }) => intercepted.fulfill({ response })),
        abort: (code) => settle(({ intercepted }) => intercepted.abort(code)),
      };
    },

    delay: (route, ms) =>
      install(route, async (intercepted) => {
        await new Promise((resolve) => setTimeout(resolve, ms));
        await intercepted.fallback();
      }),

    emptyList: (route = API_ROUTES.viewTasks) =>
      install(route, async (intercepted) => {
        const response = await intercepted.fetch();
        const page: unknown = await response.json();
        const base = page !== null && typeof page === 'object' ? page : {};
        await intercepted.fulfill({
          response,
          json: { ...base, items: [], total: 0, total_pages: 0 },
        });
      }),

    async goOffline() {
      await context.setOffline(true);
      offline = true;
      return async () => {
        await context.setOffline(false);
        offline = false;
      };
    },

    sequence: () => [...handled],

    async dispose() {
      // Held requests first, so their handlers finish; then every mock; then anything else routed.
      for (const dispose of disposers.splice(0).reverse()) await dispose();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      if (offline) await context.setOffline(false);
    },
  };
}
