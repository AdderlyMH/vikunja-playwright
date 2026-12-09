import { expect, type Locator, type Page, type Request } from '@playwright/test';
import {
  TASK_BULK_CREATE,
  TASK_PATCH,
  VIEW_TASKS,
  untilAnswered,
  untilSaved,
  type SaveOptions,
} from '../api-wait.ts';
import { KanbanBoard } from '../components/kanban-board.ts';
import { TaskDetail } from '../components/task-detail.ts';

export type ProjectViewName = 'List' | 'Gantt' | 'Table' | 'Kanban';

/**
 * A project's task views (`/projects/{id}` opens the List view). Composition: `taskDetail` and
 * `kanban` are components, not subclasses. Actions only: assertions belong in tests.
 *
 * List rows are plain `div`s inside the `list` role (no listitem), so tasks are addressed by their
 * link and their "Mark '<title>' as done" checkbox, never by a row container.
 * Done tasks: the List view's filter `done = false` hides them only after a reload or a view switch.
 * A task ticked with `toggleDone` stays visible, checked, until then (checked 2026-12-04).
 */
export class ProjectTasksPage {
  readonly page: Page;
  readonly main: Locator;
  readonly newTask: Locator;
  readonly addTaskButton: Locator;
  /** Every task's "Mark '<title>' as done" checkbox in the List: one per visible task. */
  readonly doneCheckboxes: Locator;
  /**
   * Table view data rows. The header row (`columnheader`s) sits in its own rowgroup; excluding rows
   * that have a columnheader keeps only task rows (checked 2026-12-06).
   */
  readonly tableRows: Locator;
  readonly filtersButton: Locator;
  readonly filtersDialog: Locator;
  readonly filterQuery: Locator;
  readonly showResults: Locator;
  readonly clearFilters: Locator;
  /**
   * Fallback (text): the List view's empty state "This project is currently empty." is a plain
   * paragraph with no role; it also holds the "Create a task." button, so the match is not exact
   * (checked 2026-12-07).
   */
  readonly emptyState: Locator;
  /** The "Create a task." button inside the empty state. */
  readonly createTaskButton: Locator;
  /** The 16 × 16 px icon button next to "Add a task…" that explains the magic prefixes (F-023). */
  readonly magicPrefixHelp: Locator;
  /**
   * Fallback (CSS): the List view's loading state. It is CSS only: the view's container gets
   * `loader-container is-loading` about 250 ms after its task request starts, with no `aria-busy`,
   * no progressbar or status role and no text (docs/findings.md F-030, checked 2026-12-07).
   */
  readonly loadingIndicator: Locator;
  readonly taskDetail: TaskDetail;
  readonly kanban: KanbanBoard;

  constructor(page: Page) {
    this.page = page;
    this.main = page.getByRole('main');
    this.newTask = this.main.getByRole('textbox', { name: 'Add a task…' });
    this.addTaskButton = this.main.getByRole('button', { name: 'Add', exact: true });
    this.doneCheckboxes = this.main.getByRole('checkbox', { name: /^Mark '.*' as done$/ });
    this.tableRows = this.main.getByRole('row').filter({ hasNot: page.getByRole('columnheader') });
    this.filtersButton = this.main.getByRole('button', { name: 'Filters', exact: true });
    this.filtersDialog = page.getByRole('dialog', { name: 'Filters' });
    this.filterQuery = this.filtersDialog.getByRole('textbox', { name: 'Filter query' });
    this.showResults = this.filtersDialog.getByRole('button', { name: 'Show results' });
    this.clearFilters = this.filtersDialog.getByRole('button', { name: 'Clear Filters' });
    this.emptyState = this.main.getByText('This project is currently empty.');
    this.createTaskButton = this.main.getByRole('button', { name: 'Create a task.', exact: true });
    this.magicPrefixHelp = this.main.getByRole('button', {
      name: 'Use magic prefixes to define due dates, assignees and other task properties.',
    });
    this.loadingIndicator = this.main.locator('.loader-container.is-loading');
    this.taskDetail = new TaskDetail(page);
    this.kanban = new KanbanBoard(page, this.main);
  }

  /**
   * Opens the project's List view and resolves once its first task list has been rendered: the
   * view's `GET .../views/{view}/tasks` has answered 2xx and the empty state or a task's done
   * checkbox shows. The wait is registered before navigating, so a fast answer cannot be missed.
   *
   * Why: "Add a task…" accepts input before that first answer arrives, and a task added in that
   * window is never shown; the older answer wins (docs/findings.md F-033). create-task.spec.ts
   * failed 5 of 300 runs that way (Phase 7.2).
   *
   * A non-2xx or network-failed answer resolves at once, without the render wait, so failure tests
   * assert the failure UI themselves. `{ waitForList: false }` only navigates: for tests that hold
   * the task request on purpose or never reach the List (a redirect to /login).
   */
  async goto(projectId: number, options: { waitForList?: boolean } = {}): Promise<void> {
    const url = `/projects/${String(projectId)}`;
    if (options.waitForList === false) {
      await this.page.goto(url);
      return;
    }
    const matches = (request: Request): boolean =>
      request.method() === 'GET' && VIEW_TASKS.test(new URL(request.url()).pathname);
    const responded = this.page.waitForResponse((response) => matches(response.request()));
    const failed = this.page.waitForEvent('requestfailed', { predicate: matches }).then(() => null);
    // The losing wait stays registered until its timeout; keep its rejection from going unhandled.
    responded.catch(() => undefined);
    failed.catch(() => undefined);
    await this.page.goto(url);
    const answer = await Promise.race([responded, failed]);
    if (answer?.ok() !== true) return;
    // Readiness gate on the page's own state (not an assertion of a test outcome).
    await expect(this.emptyState.or(this.doneCheckboxes.first())).toBeVisible();
  }

  viewLink(name: ProjectViewName): Locator {
    return this.main.getByRole('link', { name, exact: true });
  }

  async openView(name: ProjectViewName): Promise<void> {
    await this.viewLink(name).click();
  }

  /**
   * A project link in the sidebar's "Projects" navigation landmark. Exact: "Main navigation" also has
   * a link named "Projects" (checked 2026-12-06).
   */
  sidebarProject(title: string): Locator {
    return this.page
      .getByRole('navigation', { name: 'Projects', exact: true })
      .getByRole('link', { name: title, exact: true });
  }

  task(title: string): Locator {
    return this.main.getByRole('link', { name: title, exact: true });
  }

  doneCheckbox(title: string): Locator {
    return this.main.getByRole('checkbox', { name: `Mark '${title}' as done` });
  }

  /**
   * The Table row whose Title cell links to exactly `title`. The `#` cell's link is named "#<index>",
   * so an exact name only matches the Title link.
   */
  tableRow(title: string): Locator {
    return this.tableRows.filter({
      has: this.page.getByRole('link', { name: title, exact: true }),
    });
  }

  /**
   * Fallback (structural): the checkbox input is `is-sr-only` (0.125 px, clipped), so Playwright
   * treats it as outside the viewport. The clickable element is its parent `<label>`, which has no
   * text of its own (only an SVG). Assert state on `doneCheckbox()`, click this.
   */
  doneToggle(title: string): Locator {
    return this.doneCheckbox(title).locator('xpath=..');
  }

  /**
   * Types the title and presses Enter; resolves once the task is created. With `options.expect`
   * (mocked failure tests), resolves once the create got exactly that answer, and throws otherwise.
   */
  async addTask(title: string, options: SaveOptions = {}): Promise<void> {
    await this.newTask.fill(title);
    const submit = () => this.newTask.press('Enter');
    if (options.expect !== undefined) {
      await untilAnswered(this.page, 'POST', TASK_BULK_CREATE, submit, options.expect);
      return;
    }
    await untilSaved(this.page, 'POST', TASK_BULK_CREATE, submit);
  }

  /**
   * Presses Enter in the 'Add a task…' textbox as it is, without typing (e.g. to submit it empty).
   * No wait: an empty submit sends no request (checked 2026-12-06).
   */
  async submitNewTask(): Promise<void> {
    await this.newTask.press('Enter');
  }

  async openTask(title: string): Promise<void> {
    await this.task(title).click();
  }

  /**
   * Ticks or unticks the task in the List; resolves once saved. With `options.expect` (mocked failure
   * tests), resolves once the save got exactly that answer, and throws otherwise.
   */
  async toggleDone(title: string, options: SaveOptions = {}): Promise<void> {
    const click = () => this.doneToggle(title).click();
    if (options.expect !== undefined) {
      await untilAnswered(this.page, 'PATCH', TASK_PATCH, click, options.expect);
      return;
    }
    await untilSaved(this.page, 'PATCH', TASK_PATCH, click);
  }

  /**
   * Vikunja filter syntax, e.g. `priority >= 3` or `done = true`. No wait: applying a filter saves
   * nothing, it only re-reads the view's tasks (a GET), so assert on the result.
   */
  async filter(query: string): Promise<void> {
    await this.filtersButton.click();
    await this.filterQuery.fill(query);
    // Readiness gate: "Filter query" is a contenteditable `div` (role textbox, checked 2026-12-07),
    // so check the text before submitting it, as in TaskDetail.setDescription.
    await expect(this.filterQuery).toHaveText(query);
    await this.showResults.click();
  }
}
