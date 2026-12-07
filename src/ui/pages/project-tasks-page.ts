import type { Locator, Page } from '@playwright/test';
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
  readonly filtersButton: Locator;
  readonly filtersDialog: Locator;
  readonly filterQuery: Locator;
  readonly showResults: Locator;
  readonly clearFilters: Locator;
  readonly taskDetail: TaskDetail;
  readonly kanban: KanbanBoard;

  constructor(page: Page) {
    this.page = page;
    this.main = page.getByRole('main');
    this.newTask = this.main.getByRole('textbox', { name: 'Add a task…' });
    this.addTaskButton = this.main.getByRole('button', { name: 'Add', exact: true });
    this.filtersButton = this.main.getByRole('button', { name: 'Filters', exact: true });
    this.filtersDialog = page.getByRole('dialog', { name: 'Filters' });
    this.filterQuery = this.filtersDialog.getByRole('textbox', { name: 'Filter query' });
    this.showResults = this.filtersDialog.getByRole('button', { name: 'Show results' });
    this.clearFilters = this.filtersDialog.getByRole('button', { name: 'Clear Filters' });
    this.taskDetail = new TaskDetail(page);
    this.kanban = new KanbanBoard(page, this.main);
  }

  async goto(projectId: number): Promise<void> {
    await this.page.goto(`/projects/${String(projectId)}`);
  }

  viewLink(name: ProjectViewName): Locator {
    return this.main.getByRole('link', { name, exact: true });
  }

  async openView(name: ProjectViewName): Promise<void> {
    await this.viewLink(name).click();
  }

  task(title: string): Locator {
    return this.main.getByRole('link', { name: title, exact: true });
  }

  doneCheckbox(title: string): Locator {
    return this.main.getByRole('checkbox', { name: `Mark '${title}' as done` });
  }

  /**
   * Fallback (structural): the checkbox input is `is-sr-only` (0.125 px, clipped), so Playwright
   * treats it as outside the viewport. The clickable element is its parent `<label>`, which has no
   * text of its own (only an SVG). Assert state on `doneCheckbox()`, click this.
   */
  doneToggle(title: string): Locator {
    return this.doneCheckbox(title).locator('xpath=..');
  }

  async addTask(title: string): Promise<void> {
    await this.newTask.fill(title);
    await this.newTask.press('Enter');
  }

  async openTask(title: string): Promise<void> {
    await this.task(title).click();
  }

  async toggleDone(title: string): Promise<void> {
    await this.doneToggle(title).click();
  }

  /** Vikunja filter syntax, e.g. `priority >= 3` or `done = true`. */
  async filter(query: string): Promise<void> {
    await this.filtersButton.click();
    await this.filterQuery.fill(query);
    await this.showResults.click();
  }
}
