import { buildUserCredentials } from '../../../src/data/builders.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { LoginPage } from '../../../src/ui/index.ts';

test.describe('Login', { tag: '@ui' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Reject a wrong password', async ({ page, register }) => {
    // 1. [API seed] Register a fresh user with the `register` fixture.
    const credentials = buildUserCredentials();
    (await register(credentials)).data();
    const loginPage = new LoginPage(page);

    // 2. [UI] Open the login page and log in with a wrong password.
    await loginPage.goto();
    await loginPage.login(credentials.username, 'not-the-password');

    // 3. [UI] Read the error alert.
    await expect(loginPage.error).toHaveText('Wrong username or password.');
    await expect(page).toHaveURL('/login');
    await expect(loginPage.heading).toBeVisible();
  });
});
