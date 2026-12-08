import type { Locator, Page } from '@playwright/test';

/** `/register`. Only for the accessibility scans so far; users are registered through the API. */
export class RegisterPage {
  readonly page: Page;
  /** "Create account", disabled until the form is filled (checked 2026-12-07). */
  readonly submit: Locator;

  constructor(page: Page) {
    this.page = page;
    this.submit = page
      .getByRole('main')
      .getByRole('button', { name: 'Create account', exact: true });
  }

  async goto(): Promise<void> {
    await this.page.goto('/register');
  }
}
