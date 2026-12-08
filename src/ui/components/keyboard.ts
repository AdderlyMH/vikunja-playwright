import type { Locator, Page } from '@playwright/test';

/**
 * Keyboard-only interaction for the keyboard tests (tests/ui/a11y/keyboard.spec.ts): every key press
 * lives here, so tests never call `press()` themselves. Actions only, no assertions.
 */
export class Keyboard {
  readonly page: Page;
  /**
   * Fallback (CSS `:focus`): the focused element, if any. Matches nothing while focus is on the
   * document itself or has left the page (e.g. Tab past the last control of a modal `<dialog>`).
   */
  readonly focused: Locator;

  constructor(page: Page) {
    this.page = page;
    this.focused = page.locator(':focus');
  }

  /** The focused element inside `scope` (nothing if focus is elsewhere). */
  focusedIn(scope: Locator): Locator {
    return scope.locator(':focus');
  }

  async tab(): Promise<void> {
    await this.page.keyboard.press('Tab');
  }

  async enter(): Promise<void> {
    await this.page.keyboard.press('Enter');
  }

  async escape(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }

  /** Types into the focused element, key by key. */
  async type(text: string): Promise<void> {
    await this.page.keyboard.type(text);
  }

  /**
   * Presses Tab (or Shift+Tab) until `target` has focus and returns how many presses it took.
   * Throws after `max` presses, so a focus trap or an unreachable control fails fast.
   */
  async tabTo(
    target: Locator,
    { backwards = false, max = 50 }: { backwards?: boolean; max?: number } = {},
  ): Promise<number> {
    await target.waitFor();
    const isFocused = (): Promise<boolean> =>
      target.evaluate((element) => element === document.activeElement);
    for (let presses = 0; ; presses++) {
      if (await isFocused()) return presses;
      if (presses === max) break;
      await this.page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab');
    }
    throw new Error(`tabTo: ${target.toString()} not focused after ${String(max)} presses`);
  }
}
