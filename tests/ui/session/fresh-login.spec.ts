// Proof for CLAUDE.md Known unknowns #12 (closed 2026-12-08). Every browser context gets its own API
// login, so an expired JWT is renewed with that context's own, unspent refresh cookie, even after
// another context of the same user has refreshed. With the old shared storage state the second
// context sent a spent cookie, got 401 (code 16002) and landed on /login. Real backend, no mocks:
// the refresh must really succeed (docker-compose.yml raises the refresh rate limit for that).
import { expect, test } from '../../../src/fixtures/index.ts';

const REFRESH_PATH = '/api/v2/user/token/refresh';

test.describe('Fresh login per browser context', { tag: '@ui' }, () => {
  test(
    'an expired JWT is refreshed with the context’s own cookie and the user stays logged in',
    {
      annotation: {
        type: 'known-unknown',
        description: 'CLAUDE.md Known unknowns #12: proof that no refresh cookie is shared',
      },
    },
    async ({ page, extraContext, freshStorageState, uiUsers }) => {
      const userMenu = { name: uiUsers.owner.username, exact: true } as const;

      // 1. Another context of the same owner loads first and refreshes with its own cookie.
      await page.goto('/');
      await expect(page.getByRole('button', userMenu)).toBeVisible();

      // 2. A new context with an expired JWT in localStorage and its own valid refresh cookie.
      const state = await freshStorageState('owner', { jwt: 'expired' });
      const expiredToken = state.origins[0]?.localStorage[0]?.value;
      const context = await extraContext(state);
      const expiredPage = await context.newPage();
      const refreshed = expiredPage.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === REFRESH_PATH,
      );
      await expiredPage.goto('/');

      // The app refreshed before anything else, with success, and kept the user logged in.
      expect((await refreshed).status()).toBe(200);
      await expect(expiredPage.getByRole('button', userMenu)).toBeVisible();
      await expect(expiredPage).not.toHaveURL(/\/login/);
      expect(expiredToken).toBeDefined();
      await expect
        .poll(() => expiredPage.evaluate(() => localStorage.getItem('token')))
        .not.toBe(expiredToken);
    },
  );
});
