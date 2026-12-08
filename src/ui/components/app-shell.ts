import type { Locator, Page } from '@playwright/test';

/**
 * App-wide states that replace or surround the page content. While the browser is offline the app
 * replaces everything with an h1 "You are offline." and the paragraph "Please check your network
 * connection and try again."; when the browser is back online it renders the previous route again
 * without a reload (checked 2026-12-07).
 */
export class AppShell {
  readonly page: Page;
  readonly offlineHeading: Locator;
  /** Fallback (CSS attribute): elements marked busy. `aria-busy` is a state, not a role. */
  readonly busyRegions: Locator;
  readonly progressbars: Locator;
  /**
   * Live status regions that currently hold text. The app always renders an empty global
   * `role="status"` region for its toasts, so empty ones are left out.
   */
  readonly statusMessages: Locator;

  constructor(page: Page) {
    this.page = page;
    this.offlineHeading = page.getByRole('heading', { name: 'You are offline.', level: 1 });
    this.busyRegions = page.locator('[aria-busy="true"]');
    this.progressbars = page.getByRole('progressbar');
    this.statusMessages = page.getByRole('status').filter({ hasText: /\S/ });
  }

  /**
   * Starts counting full page loads (the `load` event) from now on; returns the counter. Lets a test
   * show that the app recovered without a reload.
   */
  countPageLoads(): () => number {
    let loads = 0;
    this.page.on('load', () => {
      loads++;
    });
    return () => loads;
  }
}
