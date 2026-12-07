import { buildUserCredentials } from '../../../src/data/builders.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { LoginPage } from '../../../src/ui/index.ts';

test.describe('Login', { tag: '@ui' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Log in with valid credentials', async ({ page, register }) => {
    // 1. [API seed] Register a fresh user with the `register` fixture.
    const credentials = buildUserCredentials();
    (await register(credentials)).data();
    const loginPage = new LoginPage(page);

    // 2. [UI] Open the login page and log in.
    await loginPage.goto();
    await loginPage.login(credentials.username, credentials.password);

    // 3. [UI] Wait for the app to load after login.
    await expect(loginPage.userMenu(credentials.username)).toBeVisible();
    await expect(page).toHaveURL('/');
    await expect(loginPage.heading).toBeHidden();
  });
});
