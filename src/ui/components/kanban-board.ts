import type { Locator, Page } from '@playwright/test';
import { BUCKET_TASKS_PUT, untilSaved } from '../api-wait.ts';

/**
 * The Kanban view of a project. Structure (fully role-based):
 * `main > list > listitem` (bucket, with an h2 name) `> list > listitem` (card, with an h3 title link).
 * Bucket list items contain card headings too, so cards exclude list items that have an h2.
 */
export class KanbanBoard {
  readonly page: Page;
  readonly root: Locator;
  readonly createBucket: Locator;

  constructor(page: Page, root: Locator = page.getByRole('main')) {
    this.page = page;
    this.root = root;
    this.createBucket = root.getByRole('button', { name: 'Create a bucket' });
  }

  bucket(name: string): Locator {
    return this.root
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('heading', { level: 2, name, exact: true }) });
  }

  /** Cards anywhere on the board, or only in `bucketName`. */
  cards(bucketName?: string): Locator {
    const scope = bucketName === undefined ? this.root : this.bucket(bucketName);
    return scope
      .getByRole('listitem')
      .filter({ has: this.page.getByRole('heading', { level: 3 }) })
      .filter({ hasNot: this.page.getByRole('heading', { level: 2 }) });
  }

  /** The card titled `title` anywhere on the board, or only in `bucketName`. */
  card(title: string, bucketName?: string): Locator {
    return this.cards(bucketName).filter({
      has: this.page.getByRole('heading', { level: 3, name: title, exact: true }),
    });
  }

  openCard(title: string): Promise<void> {
    return this.card(title).getByRole('link', { name: title, exact: true }).click();
  }

  /**
   * Drags a card into another bucket (the UI then sends `PUT .../buckets/{id}/tasks`). The board uses
   * native HTML5 drag and drop, which `dragTo()` drives; synthetic mouse steps do not register
   * (checked 2026-12-03). Resolves only after that PUT has succeeded, so a reload cannot race the
   * save (the board moves the card before the server answers).
   */
  async moveCard(title: string, toBucket: string): Promise<void> {
    await untilSaved(this.page, 'PUT', BUCKET_TASKS_PUT, () =>
      this.card(title).dragTo(this.bucket(toBucket).getByRole('list')),
    );
  }
}
