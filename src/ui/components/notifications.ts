import type { Locator, Page } from '@playwright/test';

/**
 * The app's global notifications (toasts). They render outside `main`, inside a
 * `div.vue-notification-group` with `role="status"` and `aria-live="polite"`. Each toast is a `div`
 * without a role, holding a title ("Error", "Success") and the message. An error toast stays about
 * 11 s, a success toast about 4 s. The task view also has an empty sr-only `role="status"` span, so a
 * message is located by its text (checked 2026-12-07).
 */
export class Notifications {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * The status region while it shows `text`. Use `toContainText`/`toBeVisible`: the app appends a
   * counter such as "×2" when the same notification is raised twice (F-016).
   */
  message(text: string): Locator {
    return this.page.getByRole('status').filter({ hasText: text });
  }

  /**
   * The status region while it shows any error toast (every error toast starts with the title
   * "Error"). For "no error was shown" checks: an error toast stays about 11 s, so poll its count
   * with `expectSteady` right after the step instead of checking once.
   */
  get errors(): Locator {
    return this.message('Error');
  }
}
