/**
 * The only place tests import `test` and `expect` from.
 *
 * Users are worker-scoped: each worker registers two unique users (A and B) once, with random
 * passwords, and, when a UI test needs them, the UI owner and member (in memory only, nothing on
 * disk). Every browser context logged in as the owner or the member gets its own fresh API login
 * (`uiAccounts`), so no single-use refresh cookie is ever shared (Known unknown 12, closed).
 * Tests stay independent by creating their own projects, tasks and labels.
 * Never reset data here: workers share one Vikunja instance (see CLAUDE.md "Data reset rules").
 */
import {
  test as base,
  expect,
  type APIRequest,
  type APIRequestContext,
  type BrowserContext,
  type Page,
  type TestDetailsAnnotation,
} from '@playwright/test';
import { env } from '../config/env.ts';
import { createApiClient, type ApiClient, type ApiResponse } from '../api/index.ts';
import type { RegisterInput } from '../api/clients/auth.ts';
import type { User } from '../api/contracts.ts';
import { buildUserCredentials, type UserCredentials } from '../data/builders.ts';
import {
  UI_ROLES,
  buildStorageState,
  expiredJwt,
  type StorageState,
  type UiRole,
  type UiUser,
  type UiUsers,
} from '../ui/auth-state.ts';
import { createMocks, type Mocks } from '../ui/mocks.ts';

export interface AuthedUser {
  readonly credentials: UserCredentials;
  readonly user: User;
  /** Client with `Authorization: Bearer <jwt>` for this user. */
  readonly api: ApiClient;
}

/** Options for a fresh UI login (`freshStorageState`, `uiAccounts.storageState`). */
export interface FreshLoginOptions {
  /**
   * The JWT put into localStorage. 'expired': an unsigned token with a past `exp` (`expiredJwt`),
   * next to the context's own valid refresh cookie, so the app must refresh to stay logged in.
   */
  readonly jwt?: 'valid' | 'expired';
}

/** The UI owner and member of this worker: registered on first use, in memory only. */
export interface UiAccounts {
  /** Registers the owner and the member on the first call (once per worker); later calls reuse them. */
  users: () => Promise<UiUsers>;
  /**
   * A fresh API login (`long_token`) for `role`, as a storage state: a new JWT and this login's own
   * refresh cookie. Call it once per browser context: the refresh cookie is single-use.
   */
  storageState: (role: UiRole, options?: FreshLoginOptions) => Promise<StorageState>;
}

/** Who `page` (the built-in `context`) is logged in as. Set per project in playwright.config.ts. */
export type UiAuth = 'owner' | 'none';

export interface UiAuthOptions {
  /** 'owner' (projects `chromium`, `mocked`): every test's context gets a fresh owner login. */
  uiAuth: UiAuth;
}

interface WorkerFixtures {
  userA: AuthedUser;
  userB: AuthedUser;
  /** Lazy per-worker UI users and fresh logins (see `UiAccounts`). */
  uiAccounts: UiAccounts;
  /** The UI owner and member of this worker (ids, usernames, in-memory passwords). */
  uiUsers: UiUsers;
}

/** A browser session of a fresh user, in its own context (see the `isolatedSession` fixture). */
export interface IsolatedSession {
  readonly page: Page;
  readonly username: string;
  /** A valid JWT of this user (600 s), e.g. for a mocked refresh answer (`tokenResponse()`). */
  readonly token: string;
  /** API client for the same user, for seeding. */
  readonly api: ApiClient;
  /** Route helpers for `page`, disposed in teardown like the `mocks` fixture. */
  readonly mocks: Mocks;
}

export interface IsolatedSessionOptions {
  /** The JWT put into localStorage. 'expired': an unsigned token with a past `exp` (`expiredJwt`). */
  readonly jwt: 'valid' | 'expired';
}

interface TestFixtures extends UiAuthOptions {
  /**
   * A fresh login of this worker's UI owner or member as a storage state, for a context the test
   * opens itself (`extraContext(await freshStorageState('owner', { jwt: 'expired' }))`).
   */
  freshStorageState: (role: UiRole, options?: FreshLoginOptions) => Promise<StorageState>;
  /**
   * API client logged in as this worker's UI owner, the user `page` is logged in as in the UI
   * projects. A fresh login per test: an API JWT also lives only `service.jwtttlshort` (600 s), so a
   * worker-scoped client failed with 401 once its worker had lived longer (seen with a 30 s JWT).
   */
  ownerApi: ApiClient;
  /** API client logged in as this worker's UI member (for sharing). A fresh login per test. */
  memberApi: ApiClient;
  /** Authenticated as user A. */
  api: ApiClient;
  /** Authenticated as user B, a different user, for permission tests. */
  apiB: ApiClient;
  /** No Authorization header. Always on `env.apiV2BaseUrl`, in every project. */
  anonApi: ApiClient;
  /** Builds a client for any bearer token. Its context is disposed after the test. */
  clientFor: (token: string) => Promise<ApiClient>;
  /** POST /register without a token. */
  register: (body: RegisterInput) => Promise<ApiResponse<User>>;
  /** A page logged in as the UI member (a fresh login), in its own browser context (closed after the test). */
  memberPage: Page;
  /**
   * Route helpers for `page` (src/ui/mocks.ts), for the mocked tests. Teardown removes every route,
   * aborts held requests and goes back online, so nothing is left routed or offline.
   */
  mocks: Mocks;
  /**
   * Opens another browser context with this project's settings (base URL, locale, time zone,
   * service workers) and a fresh owner login unless another storage state is given. Closed in
   * teardown.
   */
  extraContext: (storageState?: string | StorageState) => Promise<BrowserContext>;
  /**
   * Registers a fresh user, logs in through the API (`long_token`) and opens a page for them in its
   * own context with the JWT chosen in `options` and the user's own refresh cookie. Use it when the
   * test needs a user of its own (a clean sidebar, a session to break). Closed in teardown, with its
   * mocks disposed first.
   */
  isolatedSession: (options: IsolatedSessionOptions) => Promise<IsolatedSession>;
  /**
   * A new browser context with this project's settings and a cold cache (perf tests: one per load).
   * With `token`, that JWT is in localStorage and there is no refresh cookie: the app's load-time
   * refresh then fails (401), which is harmless while the JWT is valid (CLAUDE.md "UI test layer").
   * Closed in teardown.
   */
  coldContext: (token?: string) => Promise<BrowserContext>;
}

function newApiContext(request: APIRequest, token?: string): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: env.apiV2BaseUrl,
    ...(token !== undefined && { extraHTTPHeaders: { Authorization: `Bearer ${token}` } }),
  });
}

async function provideUser(
  request: APIRequest,
  use: (user: AuthedUser) => Promise<void>,
): Promise<void> {
  const anonContext = await newApiContext(request);
  const anon = createApiClient(anonContext);
  const credentials = buildUserCredentials();
  const user = (await anon.auth.register(credentials)).data();
  const { token } = (
    await anon.auth.login({ username: credentials.username, password: credentials.password })
  ).data();
  await anonContext.dispose();

  const authedContext = await newApiContext(request, token);
  await use({ credentials, user, api: createApiClient(authedContext) });
  await authedContext.dispose();
}

/** Logs in for one test's API calls (seeding); browser contexts get their own logins. */
async function provideUiApi(
  request: APIRequest,
  user: UiUser,
  use: (api: ApiClient) => Promise<void>,
): Promise<void> {
  const anonContext = await newApiContext(request);
  const { token } = (
    await createApiClient(anonContext).auth.login({
      username: user.username,
      password: user.password,
    })
  ).data();
  await anonContext.dispose();
  const authedContext = await newApiContext(request, token);
  await use(createApiClient(authedContext));
  await authedContext.dispose();
}

async function registerUiUsers(request: APIRequest): Promise<UiUsers> {
  const context = await newApiContext(request);
  try {
    const anon = createApiClient(context);
    const users: Partial<Record<UiRole, UiUser>> = {};
    for (const role of UI_ROLES) {
      const credentials = buildUserCredentials();
      const user = (await anon.auth.register(credentials)).data();
      users[role] = { id: user.id, username: credentials.username, password: credentials.password };
    }
    return users as UiUsers;
  } finally {
    await context.dispose();
  }
}

/** One API login (`long_token`) in its own request context, so its cookie jar holds only this login's cookie. */
async function freshLogin(
  request: APIRequest,
  user: UiUser,
  { jwt = 'valid' }: FreshLoginOptions = {},
): Promise<StorageState> {
  const context = await newApiContext(request);
  try {
    const { token } = (
      await createApiClient(context).auth.login({
        username: user.username,
        password: user.password,
        long_token: true,
      })
    ).data();
    const { cookies } = await context.storageState();
    return buildStorageState(env.baseUrl, jwt === 'expired' ? expiredJwt(user.id) : token, cookies);
  } finally {
    await context.dispose();
  }
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  uiAuth: ['none', { option: true }],
  userA: [
    async ({ playwright }, use) => {
      await provideUser(playwright.request, use);
    },
    { scope: 'worker' },
  ],
  userB: [
    async ({ playwright }, use) => {
      await provideUser(playwright.request, use);
    },
    { scope: 'worker' },
  ],
  // Lazy: a worker registers the UI users only when a test needs them (never in api, perf, visual).
  // Global setup has reset the data before any worker starts.
  uiAccounts: [
    async ({ playwright }, use) => {
      let users: Promise<UiUsers> | undefined;
      const accounts: UiAccounts = {
        users: () => (users ??= registerUiUsers(playwright.request)),
        storageState: async (role, options) =>
          freshLogin(playwright.request, (await accounts.users())[role], options),
      };
      await use(accounts);
    },
    { scope: 'worker' },
  ],
  uiUsers: [
    async ({ uiAccounts }, use) => {
      await use(await uiAccounts.users());
    },
    { scope: 'worker' },
  ],
  // The built-in context (and so `page`) of every test in a `uiAuth: 'owner'` project gets a fresh
  // owner login. A storage state set with test.use (e.g. logged out) wins.
  storageState: async ({ storageState, uiAuth, uiAccounts }, use) => {
    await use(
      uiAuth === 'owner' && storageState === undefined
        ? await uiAccounts.storageState('owner')
        : storageState,
    );
  },
  freshStorageState: async ({ uiAccounts }, use) => {
    await use((role, options) => uiAccounts.storageState(role, options));
  },
  ownerApi: async ({ playwright, uiUsers }, use) => {
    await provideUiApi(playwright.request, uiUsers.owner, use);
  },
  memberApi: async ({ playwright, uiUsers }, use) => {
    await provideUiApi(playwright.request, uiUsers.member, use);
  },
  memberPage: async ({ browser, baseURL, uiAccounts }, use) => {
    const context = await browser.newContext({
      ...(baseURL !== undefined && { baseURL }),
      storageState: await uiAccounts.storageState('member'),
    });
    await use(await context.newPage());
    await context.close();
  },
  mocks: async ({ page }, use) => {
    const mocks = createMocks(page);
    try {
      await use(mocks);
    } finally {
      await mocks.dispose();
    }
  },
  extraContext: async (
    { browser, baseURL, locale, timezoneId, serviceWorkers, uiAccounts },
    use,
  ) => {
    const contexts: BrowserContext[] = [];
    try {
      await use(async (storageState) => {
        const context = await browser.newContext({
          ...(baseURL !== undefined && { baseURL }),
          ...(locale !== undefined && { locale }),
          ...(timezoneId !== undefined && { timezoneId }),
          serviceWorkers,
          storageState: storageState ?? (await uiAccounts.storageState('owner')),
        });
        contexts.push(context);
        return context;
      });
    } finally {
      // Closing a context that the test already closed is a no-op.
      await Promise.all(contexts.map((context) => context.close()));
    }
  },
  isolatedSession: async ({ playwright, extraContext }, use) => {
    const apiContexts: APIRequestContext[] = [];
    const sessionMocks: Mocks[] = [];
    try {
      await use(async ({ jwt }) => {
        // A fresh request context per user, so its cookie jar holds only this user's refresh token.
        const loginContext = await newApiContext(playwright.request);
        apiContexts.push(loginContext);
        const auth = createApiClient(loginContext).auth;
        const credentials = buildUserCredentials();
        const user = (await auth.register(credentials)).data();
        const { token } = (
          await auth.login({
            username: credentials.username,
            password: credentials.password,
            long_token: true,
          })
        ).data();
        const { cookies } = await loginContext.storageState();
        const authed = await newApiContext(playwright.request, token);
        apiContexts.push(authed);
        const browserToken = jwt === 'expired' ? expiredJwt(user.id) : token;
        const context = await extraContext(buildStorageState(env.baseUrl, browserToken, cookies));
        const page = await context.newPage();
        const mocks = createMocks(page);
        sessionMocks.push(mocks);
        return {
          page,
          username: credentials.username,
          token,
          api: createApiClient(authed),
          mocks,
        };
      });
    } finally {
      for (const mocks of sessionMocks) await mocks.dispose();
      await Promise.all(apiContexts.map((context) => context.dispose()));
    }
  },
  coldContext: async ({ extraContext }, use) => {
    await use((token) =>
      extraContext(
        token === undefined
          ? { cookies: [], origins: [] }
          : buildStorageState(env.baseUrl, token, []),
      ),
    );
  },
  api: async ({ userA }, use) => {
    await use(userA.api);
  },
  apiB: async ({ userB }, use) => {
    await use(userB.api);
  },
  // Own context on the API base URL, not the built-in `request`: that one uses the project baseURL,
  // which is the UI origin in browser projects, so /register would hit the frontend.
  anonApi: async ({ playwright }, use) => {
    const context = await newApiContext(playwright.request);
    await use(createApiClient(context));
    await context.dispose();
  },
  clientFor: async ({ playwright }, use) => {
    const contexts: APIRequestContext[] = [];
    await use(async (token) => {
      const context = await newApiContext(playwright.request, token);
      contexts.push(context);
      return createApiClient(context);
    });
    await Promise.all(contexts.map((context) => context.dispose()));
  },
  register: async ({ anonApi }, use) => {
    await use((body) => anonApi.auth.register(body));
  },
});

export { expect };

/**
 * `test` for the visual tests (tests/visual/, project `visual`). Its auto worker fixture fails every
 * test at once unless the run is inside the pinned Playwright container (scripts/visual-docker.mjs
 * sets VISUAL_IN_DOCKER), before any page opens, so a host run can never write or compare against
 * host-rendered screenshots (CLAUDE.md "Visual tests").
 */
export const visualTest = test.extend<object, { visualContainerGuard: undefined }>({
  visualContainerGuard: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires an object pattern here.
    async ({}, use) => {
      if (!env.visualInDocker) {
        throw new Error(
          'Visual tests run only inside the pinned Playwright image: use `npm run test:visual` ' +
            '(or `npm run test:visual:update` to regenerate baselines). Host-rendered screenshots ' +
            'differ from the committed baselines and must never be written.',
        );
      }
      await use(undefined);
    },
    { scope: 'worker', auto: true },
  ],
});

/**
 * Waits until `probe` has returned the same value (compared as JSON) for `samples` consecutive polls,
 * `intervalMs` apart, and returns that value. For counts whose final value is timing-dependent (the
 * app refreshes the token once or twice on load): let them settle before the step under test.
 */
export async function settledValue<T>(
  probe: () => Promise<T>,
  { samples = 5, intervalMs = 200 }: { samples?: number; intervalMs?: number } = {},
): Promise<T> {
  let last = '';
  let lastValue: T | undefined;
  let steady = 0;
  await expect
    .poll(
      async () => {
        const value = await probe();
        const json = JSON.stringify(value);
        steady = json === last ? steady + 1 : 1;
        last = json;
        lastValue = value;
        return steady >= samples;
      },
      {
        message: 'value to settle',
        intervals: [intervalMs],
        timeout: samples * intervalMs + 10_000,
      },
    )
    .toBe(true);
  return lastValue as T;
}

/**
 * Asserts that `probe` keeps returning `expected` (compared as JSON) for `samples` consecutive polls,
 * `intervalMs` apart: a "stays unchanged" check without sleeps, driven by `expect.poll` intervals.
 * Any other value is reported as `{ unexpected: <value> }` and the poll fails at its timeout. Use it
 * for "nothing was stored" checks after a forced failure, where an instant check would prove nothing.
 */
export async function expectSteady<T>(
  probe: () => Promise<T>,
  expected: T,
  { samples = 5, intervalMs = 200 }: { samples?: number; intervalMs?: number } = {},
): Promise<void> {
  const want = JSON.stringify(expected);
  let steady = 0;
  await expect
    .poll(
      async () => {
        const value = await probe();
        if (JSON.stringify(value) !== want) {
          steady = 0;
          return { unexpected: value };
        }
        steady++;
        return steady >= samples ? 'steady' : 'checking';
      },
      {
        message: `expected ${want} to stay unchanged for ${String(samples)} polls`,
        intervals: [intervalMs],
        timeout: samples * intervalMs + 5_000,
      },
    )
    .toBe('steady');
}

/** Annotation that links a test to an entry in docs/findings.md, e.g. `finding('F-001')`. */
export function finding(id: `F-${string}`): TestDetailsAnnotation {
  return { type: 'finding', description: `docs/findings.md#${id.toLowerCase()}` };
}
