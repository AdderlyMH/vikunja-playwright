import { expect, type Locator, type Page } from '@playwright/test';
import {
  SAVED_INDICATOR,
  TASK_PATCH,
  TASK_SAVED_TOAST,
  untilAnswered,
  untilSaved,
  untilShown,
  type SaveOptions,
} from '../api-wait.ts';

/** Priority labels as the priority select shows them (values 0 to 5). */
export type PriorityLabel = 'Unset' | 'Low' | 'Medium' | 'High' | 'Urgent' | 'DO NOW';

/** en-US long date, as the date picker names its day buttons ("December 20, 2026"). */
const dayButtonName = (date: Date): string =>
  date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
const monthName = (date: Date): string =>
  date.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });

/**
 * The task detail view (`/tasks/{id}`, also shown when a task is opened from a project view).
 * Actions only: assertions belong in tests.
 */
export class TaskDetail {
  readonly page: Page;
  readonly root: Locator;
  /** The title is an `<h1 contenteditable aria-label="Title">`. */
  readonly title: Locator;
  /**
   * The task header: the title's parent `div.heading`, holding the "#<index>" button and the title.
   * No role or landmark of its own (checked 2026-12-07); used for its ARIA snapshot.
   */
  readonly header: Locator;
  /** The tiptap editor: a contenteditable `div` with an aria-label (shown as text, not a textbox role). */
  readonly description: Locator;
  /**
   * The Description section: the parent of its h2. Not exact: while "Saved!" is shown, the
   * heading's name is "Description Saved!" (checked 2026-12-07).
   */
  readonly descriptionSection: Locator;
  readonly saveDescription: Locator;
  /** Shown under a saved description; makes the read-only editor editable. */
  readonly editDescription: Locator;
  readonly markDone: Locator;
  readonly markUndone: Locator;
  readonly setPriority: Locator;
  readonly priority: Locator;
  readonly setDueDate: Locator;
  readonly removeDueDate: Locator;
  readonly dueDateDialog: Locator;
  readonly backToProject: Locator;
  /** The breadcrumb button "Kanban bucket: <name>". */
  readonly bucket: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('main');
    this.title = this.root.getByRole('heading', { name: 'Title', level: 1 });
    this.header = this.title.locator('xpath=..');
    this.description = this.root.getByLabel(/^Enter a description/);
    this.descriptionSection = this.root
      .getByRole('heading', { name: 'Description', level: 2 })
      .locator('xpath=..');
    this.saveDescription = this.root.getByRole('button', { name: 'Save', exact: true });
    this.editDescription = this.root.getByRole('button', { name: 'Edit', exact: true });
    this.markDone = this.root.getByRole('button', { name: 'Mark task done!' });
    this.markUndone = this.root.getByRole('button', { name: 'Mark as undone' });
    this.setPriority = this.root.getByRole('button', { name: 'Set Priority' });
    this.priority = this.root.getByRole('combobox', { name: 'Priority' });
    this.setDueDate = this.root.getByRole('button', { name: 'Set Due Date' });
    this.removeDueDate = this.root.getByRole('button', { name: 'Remove due date' });
    this.dueDateDialog = page.getByRole('dialog', { name: 'Due Date' });
    this.backToProject = this.root.getByRole('button', { name: 'Back to project' });
    this.bucket = this.root.getByRole('button', { name: /^Kanban bucket: / });
  }

  async goto(taskId: number): Promise<void> {
    await this.page.goto(`/tasks/${String(taskId)}`);
  }

  /** Clicks "Mark task done!" (the button then becomes "Mark as undone"); resolves once saved. */
  async complete(): Promise<void> {
    await untilSaved(this.page, 'PATCH', TASK_PATCH, () => this.markDone.click());
  }

  /**
   * Types the new title and presses Enter; resolves once the app has applied the save. The title is
   * a contenteditable `<h1>`, so the text is checked before Enter (as in `setDescription`). Gate:
   * `document.title` becomes "<title> | Vikunja" only after the app has processed the PATCH response
   * (8-42 ms after it, 2026-12-07); a save sent before that would put the old title back (F-015).
   *
   * With `options.expect` (mocked failure tests): resolves once the PATCH got exactly that answer and
   * throws on any other (also when the mock did not match and the real save succeeded). No "applied"
   * gate then: a failed rename never changes `document.title` (F-016).
   */
  async rename(title: string, options: SaveOptions = {}): Promise<void> {
    await this.title.fill(title);
    await expect(this.title).toHaveText(title);
    const submit = () => this.title.press('Enter');
    if (options.expect !== undefined) {
      await untilAnswered(this.page, 'PATCH', TASK_PATCH, submit, options.expect);
      return;
    }
    await untilSaved(this.page, 'PATCH', TASK_PATCH, submit);
    await expect(this.page).toHaveTitle(`${title} | Vikunja`);
  }

  /**
   * Replaces the description and clicks Save; resolves once saved. A task that already has a
   * description shows the editor read-only (`contenteditable="false"`) behind an "Edit" button, so
   * that is clicked first. Call it once the task has loaded (e.g. after asserting its title).
   *
   * The `expect` calls are readiness gates, not test assertions. After "Edit" the editor turns
   * editable first and the app focuses it with the caret at the end about 20 ms later (2.8.0,
   * checked 2026-12-07). `fill` selects the text in the page and inserts it in a separate driver
   * call; if that late focus lands in between, the new text is appended to the old one (seen on
   * CI). So: wait until it is editable and focused, fill, and check the text before Save.
   */
  async setDescription(text: string): Promise<void> {
    await this.description.waitFor();
    // Not isEditable(): it throws on contenteditable="false" instead of returning false.
    if ((await this.description.getAttribute('contenteditable')) === 'false') {
      await this.editDescription.click();
      await expect(this.description).toHaveAttribute('contenteditable', 'true');
      await expect(this.description).toBeFocused();
    }
    await this.description.fill(text);
    // Save must never send half-applied content.
    await expect(this.description).toHaveText(text);
    // Gate: "Saved!" is added to the Description section once the app has applied the save
    // (F-015). Scoped to the section: the title's own "Saved!" may still be shown after a rename.
    await untilShown(this.descriptionSection, SAVED_INDICATOR, () =>
      untilSaved(this.page, 'PATCH', TASK_PATCH, () => this.saveDescription.click()),
    );
  }

  /**
   * Selecting an option saves at once; resolves once the app has applied the save. Gate: the
   * success toast is added only after the app has processed the PATCH response; opening the Due
   * Date dialog before that let the late update close the dialog (F-015). Throws if a success
   * toast is still shown from an earlier save (the app adds no second one, see `untilShown`).
   */
  async choosePriority(label: PriorityLabel): Promise<void> {
    if (!(await this.priority.isVisible())) await this.setPriority.click();
    await untilShown(this.page.locator('body'), TASK_SAVED_TOAST, () =>
      untilSaved(this.page, 'PATCH', TASK_PATCH, async () => {
        await this.priority.selectOption({ label });
      }),
    );
  }

  /**
   * Picks the calendar day of `date` (UTC) and confirms; resolves once saved (2xx only). The time
   * stays at the picker's default. Only Confirm sends a request (month, year and day send none).
   *
   * No "applied" gate: the only signal is the success toast, and after `choosePriority` (about 4 s)
   * that toast is still shown and no new one is added (2026-12-07). So a save right after this one
   * can still race it (F-015); tests check the final state through the API after a reload.
   */
  async chooseDueDate(date: Date): Promise<void> {
    await this.setDueDate.click();
    const dialog = this.dueDateDialog;
    await dialog.getByRole('combobox', { name: 'Month' }).selectOption({ label: monthName(date) });
    const year = dialog.getByRole('textbox', { name: 'Year' });
    await year.fill(String(date.getUTCFullYear()));
    // The calendar only switches to the typed year on Enter.
    await year.press('Enter');
    await dialog.getByRole('button', { name: dayButtonName(date), exact: true }).click();
    await untilSaved(this.page, 'PATCH', TASK_PATCH, () =>
      dialog.getByRole('button', { name: 'Confirm' }).click(),
    );
  }
}
