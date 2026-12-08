import type { Locator, Page } from '@playwright/test';

/** `/login`. Only for the UI login tests; every other test starts logged in through storage state. */
export class LoginPage {
  readonly page: Page;
  /** The login form, by its stable id (for the ARIA snapshot of the form only). */
  readonly form: Locator;
  readonly heading: Locator;
  readonly username: Locator;
  /** exact: the "Show the password" toggle button also has "password" in its label. */
  readonly password: Locator;
  readonly stayLoggedIn: Locator;
  /** Fallback (text): `check()` on the checkbox does not change its state; clicking the label does. */
  readonly stayLoggedInLabel: Locator;
  readonly submit: Locator;
  /** "Wrong username or password." after a failed login. */
  readonly error: Locator;

  constructor(page: Page) {
    this.page = page;
    const main = page.getByRole('main');
    this.form = main.locator('#loginform');
    this.heading = main.getByRole('heading', { name: 'Login', exact: true });
    this.username = main.getByLabel('Username Or Email Address');
    this.password = main.getByLabel('Password', { exact: true });
    this.stayLoggedIn = main.getByRole('checkbox', { name: 'Stay logged in' });
    this.stayLoggedInLabel = main.getByText('Stay logged in', { exact: true });
    this.submit = main.getByRole('button', { name: 'Login', exact: true });
    this.error = main.getByRole('alert');
  }

  /**
   * After a successful login: the app's user menu button, named after the username (checked
   * 2026-12-04). Here and not in an app-shell object, because only the login tests need it so far.
   */
  userMenu(username: string): Locator {
    return this.page.getByRole('button', { name: username, exact: true });
  }

  async goto(): Promise<void> {
    await this.page.goto('/login');
  }

  async login(username: string, password: string, options: { stayLoggedIn?: boolean } = {}) {
    await this.username.fill(username);
    await this.password.fill(password);
    if (options.stayLoggedIn === true) await this.stayLoggedInLabel.click();
    await this.submit.click();
  }
}
