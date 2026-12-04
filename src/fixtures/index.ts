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
  type TestDetailsAnnotation,
} from '@playwright/test';
import { env } from '../config/env.ts';
import { createApiClient, type ApiClient, type ApiResponse } from '../api/index.ts';
import type { RegisterInput } from '../api/clients/auth.ts';
import type { User } from '../api/contracts.ts';
import { buildUserCredentials, type UserCredentials } from '../data/builders.ts';

export interface AuthedUser {
  readonly credentials: UserCredentials;
  readonly user: User;
  /** Client with `Authorization: Bearer <jwt>` for this user. */
  readonly api: ApiClient;
}

interface WorkerFixtures {
  userA: AuthedUser;
  userB: AuthedUser;
}

interface TestFixtures {
  /** Authenticated as user A. */
  api: ApiClient;
  /** Authenticated as user B, a different user, for permission tests. */
  apiB: ApiClient;
  /** No Authorization header. */
  anonApi: ApiClient;
  /** Builds a client for any bearer token. Its context is disposed after the test. */
  clientFor: (token: string) => Promise<ApiClient>;
  /** POST /register without a token. */
  register: (body: RegisterInput) => Promise<ApiResponse<User>>;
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
  api: async ({ userA }, use) => {
    await use(userA.api);
  },
  apiB: async ({ userB }, use) => {
    await use(userB.api);
  },
  anonApi: async ({ request }, use) => {
    await use(createApiClient(request));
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
