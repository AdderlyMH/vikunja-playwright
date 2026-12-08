import type { Locator, Page } from '@playwright/test';

/**
 * The browser's fixed "now" for the visual tests. The List, Kanban and task view show due dates
 * relative to now ("Due in 2 months"), which would change with the calendar. A fixed instant in the
 * past keeps them stable and keeps the session valid: the frontend compares the JWT's `exp` (real
 * time + 600 s) with this clock, so the token always looks unexpired. Timers keep running
 * (`setFixedTime` freezes only `Date`), so the app's refresh and polling still work.
 */
export const VISUAL_NOW = new Date('2026-12-01T12:00:00Z');

/** Freezes the page's `Date` at `VISUAL_NOW`. Call before the first navigation. */
export async function freezeClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(VISUAL_NOW);
}

/**
 * Readiness gate before a screenshot: waits until no finite CSS animation or transition is running
 * (infinite ones, such as a spinner, are ignored). An autofocused input (login username, "Add a
 * task…") starts 6 focus transitions; `toHaveScreenshot({ animations: 'disabled' })` alone left
 * 1-unit colour differences at its rounded corners in 2 of 20 loads, with this wait 0 of 20 (probe
 * in the container, 2026-12-07). So tolerance can stay at zero.
 */
export async function untilAnimationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
}

/**
 * Every region the visual tests mask, built in one place with the reason next to each (listed in
 * CLAUDE.md "Visual tests"). Only content that is dynamic by nature: each test runs as a fresh user
 * whose username is random (`buildUserCredentials()`), so anything that shows it, or is laid out
 * around it, differs per run. Titles, the task index (#1 in a fresh project) and dates under the
 * frozen clock are not masked.
 */
export class VisualMasks {
  readonly page: Page;
  /**
   * The whole app header ("main navigation" banner). It shows the random username, and its centred
   * project title and icons move with the username's rendered width (sub-pixel shifts in 5 of 5
   * probe runs, also with a digits-only username and with only the user menu masked; 2026-12-07).
   */
  readonly header: Locator;
  /** Task view: the comment box's profile picture, "<username>'s profile image" (initial and colour). */
  readonly commentAvatar: Locator;
  /** Task view: "Created <relative time> by <username>" (below the fold of a 1280 × 720 shot). */
  readonly createdBy: Locator;

  constructor(page: Page, username: string) {
    this.page = page;
    this.header = page.getByRole('banner', { name: 'main navigation' });
    this.commentAvatar = page.getByRole('figure', { name: `${username}'s profile image` });
    this.createdBy = page.getByRole('main').getByText(`by ${username}`);
  }

  /** All masks, for `toHaveScreenshot({ mask })`. A mask that matches nothing masks nothing. */
  get all(): Locator[] {
    return [this.header, this.commentAvatar, this.createdBy];
  }
}
