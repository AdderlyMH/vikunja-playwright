/**
 * Setup project: registers one owner and one member through the API, once per run and serially, and
 * writes `.auth/<role>.json` (storage state) and `.auth/users.json`. The chromium project depends on it.
 * Runs after global setup, so the users exist in freshly reset data.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApiClient } from '../../src/api/index.ts';
import { env } from '../../src/config/env.ts';
import { buildUserCredentials } from '../../src/data/builders.ts';
import { expect, test as setup } from '../../src/fixtures/index.ts';
import {
  AUTH_DIR,
  UI_ROLES,
  UI_USERS_PATH,
  buildStorageState,
  storageStatePath,
  type UiRole,
  type UiUser,
} from '../../src/ui/auth-state.ts';

setup.describe.configure({ mode: 'serial' });

setup('register UI users and save their browser state', async ({ playwright, browser }) => {
  mkdirSync(AUTH_DIR, { recursive: true });
  const users: Partial<Record<UiRole, UiUser>> = {};

  for (const role of UI_ROLES) {
    // A fresh request context per user, so its cookie jar holds only this user's refresh token.
    const context = await playwright.request.newContext({ baseURL: env.apiV2BaseUrl });
    const api = createApiClient(context);
    const credentials = buildUserCredentials();
    const user = (await api.auth.register(credentials)).data();
    // long_token: the refresh cookie lasts 30 days instead of 3. The JWT is 600 s either way.
    const { token } = (
      await api.auth.login({
        username: credentials.username,
        password: credentials.password,
        long_token: true,
      })
    ).data();
    const { cookies } = await context.storageState();
    await context.dispose();
    expect(cookies.map((cookie) => cookie.name)).toContain('vikunja_refresh_token');

    // Let the frontend load once with this state, so it accepts the token, and save what it keeps.
    const browserContext = await browser.newContext({
      baseURL: env.baseUrl,
      storageState: buildStorageState(env.baseUrl, token, cookies),
    });
    const page = await browserContext.newPage();
    await page.goto('/');
    // The user menu button in the top bar is named after the user: we are logged in.
    await expect(
      page.getByRole('button', { name: credentials.username, exact: true }),
    ).toBeVisible();
    await expect(page).not.toHaveURL(/\/login/);
    await browserContext.storageState({ path: storageStatePath(role) });
    await browserContext.close();

    users[role] = { id: user.id, username: credentials.username, password: credentials.password };
  }

  writeFileSync(UI_USERS_PATH, `${JSON.stringify(users, null, 2)}\n`);
});
