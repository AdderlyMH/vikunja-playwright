/**
 * The only place tests import `test` and `expect` from.
 *
 * Users are worker-scoped: each worker registers two unique users (A and B) once, with random
 * passwords. Tests stay independent by creating their own projects, tasks and labels.
 * Never reset data here: workers share one Vikunja instance (see CLAUDE.md "Data reset rules").
 */
import {
  test as base,
  expect,
  type APIRequest,
  type APIRequestContext,
  type Page,
  type TestDetailsAnnotation,
} from '@playwright/test';
import { env } from '../config/env.ts';
import { createApiClient, type ApiClient, type ApiResponse } from '../api/index.ts';
import type { RegisterInput } from '../api/clients/auth.ts';
import type { User } from '../api/contracts.ts';
import { buildUserCredentials, type UserCredentials } from '../data/builders.ts';
import { readUiUsers, storageStatePath, type UiUser, type UiUsers } from '../ui/auth-state.ts';
import { createMocks, type Mocks } from '../ui/mocks.ts';

export interface AuthedUser {
  readonly credentials: UserCredentials;
  readonly user: User;
  /** Client with `Authorization: Bearer <jwt>` for this user. */
  readonly api: ApiClient;
}

interface WorkerFixtures {
  userA: AuthedUser;
  userB: AuthedUser;
  /** UI users from the setup project (`.auth/users.json`). Only available in the chromium project. */
  uiUsers: UiUsers;
  /** API client logged in as the UI owner, the user in the chromium project's default storage state. */
  ownerApi: ApiClient;
  /** API client logged in as the UI member, the second user (for sharing). */
  memberApi: ApiClient;
}

interface TestFixtures {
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
  /** A page logged in as the UI member, in its own browser context (closed after the test). */
  memberPage: Page;
  /**
   * Route helpers for `page` (src/ui/mocks.ts), for the mocked tests. Teardown removes every route,
   * aborts held requests and goes back online, so nothing is left routed or offline.
   */
  mocks: Mocks;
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

/** Logs in fresh per worker, so the API client does not depend on the 600 s JWT in the storage state. */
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

export const test = base.extend<TestFixtures, WorkerFixtures>({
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
  uiUsers: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires an object pattern here.
    async ({}, use) => {
      await use(readUiUsers());
    },
    { scope: 'worker' },
  ],
  ownerApi: [
    async ({ playwright, uiUsers }, use) => {
      await provideUiApi(playwright.request, uiUsers.owner, use);
    },
    { scope: 'worker' },
  ],
  memberApi: [
    async ({ playwright, uiUsers }, use) => {
      await provideUiApi(playwright.request, uiUsers.member, use);
    },
    { scope: 'worker' },
  ],
  memberPage: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({
      ...(baseURL !== undefined && { baseURL }),
      storageState: storageStatePath('member'),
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

/** Annotation that links a test to an entry in docs/findings.md, e.g. `finding('F-001')`. */
export function finding(id: `F-${string}`): TestDetailsAnnotation {
  return { type: 'finding', description: `docs/findings.md#${id.toLowerCase()}` };
}
