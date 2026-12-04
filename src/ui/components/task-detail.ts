import type { Locator, Page } from '@playwright/test';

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
  /** The tiptap editor: a contenteditable `div` with an aria-label (shown as text, not a textbox role). */
  readonly description: Locator;
  readonly saveDescription: Locator;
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
    this.description = this.root.getByLabel(/^Enter a description/);
    this.saveDescription = this.root.getByRole('button', { name: 'Save', exact: true });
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

  async rename(title: string): Promise<void> {
    await this.title.fill(title);
    await this.title.press('Enter');
  }

  async setDescription(text: string): Promise<void> {
    await this.description.fill(text);
    await this.saveDescription.click();
  }

  async choosePriority(label: PriorityLabel): Promise<void> {
    if (!(await this.priority.isVisible())) await this.setPriority.click();
    await this.priority.selectOption({ label });
  }

  /** Picks the calendar day of `date` (UTC) and confirms. The time stays at the picker's default. */
  async chooseDueDate(date: Date): Promise<void> {
    await this.setDueDate.click();
    const dialog = this.dueDateDialog;
    await dialog.getByRole('combobox', { name: 'Month' }).selectOption({ label: monthName(date) });
    const year = dialog.getByRole('textbox', { name: 'Year' });
    await year.fill(String(date.getUTCFullYear()));
    // The calendar only switches to the typed year on Enter.
    await year.press('Enter');
    await dialog.getByRole('button', { name: dayButtonName(date), exact: true }).click();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
  }
}
