import type { Locator, Page } from '@playwright/test';

/** Share permission labels as the per-user permission select shows them. */
export type SharePermission = 'Read only' | 'Read & write' | 'Admin';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The "Share this project" dialog (`/projects/{id}/settings/share`, also reached through the project
 * settings menu, then "Share"). Actions only: assertions belong in tests.
 *
 * The user and team sections each have a button named exactly "Share", with identical markup and
 * no landmark around them. `usersSection` is a structural fallback: the `div` that contains the
 * "Shared with these users" heading but not the teams heading (exactly one, checked 2026-12-04).
 */
export class ShareDialog {
  readonly page: Page;
  readonly root: Locator;
  readonly usersSection: Locator;
  /** A combobox that reacts to key events only: type with `pressSequentially`, not `fill`. */
  readonly userSearch: Locator;
  /** Disabled until a user is picked from the results. */
  readonly shareWithUserButton: Locator;
  readonly close: Locator;
  /**
   * The dialog's content card (640 × 582 px): the parent of the dialog's own banner (its header).
   * The `<dialog>` element itself covers the whole viewport, page behind included (checked 2026-12-07).
   */
  readonly card: Locator;
  /** The teams section: the `div` with the teams heading but not the users heading (mirror of `usersSection`). */
  readonly teamsSection: Locator;
  readonly teamSearch: Locator;
  readonly shareWithTeamButton: Locator;
  readonly createLinkShare: Locator;
  /** "Cancel" in the dialog footer (a `contentinfo` landmark inside the dialog). */
  readonly cancel: Locator;
  /**
   * The project settings menu button in the app header ("main navigation" banner). Exact banner name:
   * the dialog has its own unnamed banner, and the sidebar repeats the button once per project.
   */
  readonly menuButton: Locator;
  /** The "Share" link in that menu (shown once `menuButton` is activated). */
  readonly menuShareLink: Locator;
  /**
   * Fallback (text): "Not shared with any users yet." is a plain paragraph with no role. Exact, because
   * the teams section has a twin "Not shared with any teams yet." (checked 2026-12-06).
   */
  readonly noUsersMessage: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.getByRole('dialog', { name: 'Share this project' });
    this.usersSection = this.root
      .locator('div')
      .filter({ has: page.getByRole('heading', { name: 'Shared with these users', exact: true }) })
      .filter({
        hasNot: page.getByRole('heading', { name: 'Shared with these teams', exact: true }),
      });
    this.userSearch = this.root.getByRole('combobox', {
      name: 'Search for a user to share this project with',
    });
    this.shareWithUserButton = this.usersSection.getByRole('button', {
      name: 'Share',
      exact: true,
    });
    this.close = this.root.getByRole('button', { name: 'Close dialog' });
    this.card = this.root.getByRole('banner').locator('xpath=..');
    this.teamsSection = this.root
      .locator('div')
      .filter({ has: page.getByRole('heading', { name: 'Shared with these teams', exact: true }) })
      .filter({
        hasNot: page.getByRole('heading', { name: 'Shared with these users', exact: true }),
      });
    this.teamSearch = this.root.getByRole('combobox', {
      name: 'Search for a team to share this project with',
    });
    this.shareWithTeamButton = this.teamsSection.getByRole('button', {
      name: 'Share',
      exact: true,
    });
    this.createLinkShare = this.root.getByRole('button', { name: 'Create a link share' });
    this.cancel = this.root.getByRole('button', { name: 'Cancel', exact: true });
    const header = page.getByRole('banner', { name: 'main navigation' });
    this.menuButton = header.getByRole('button', { name: 'Open project settings menu' });
    this.menuShareLink = header.getByRole('link', { name: 'Share', exact: true });
    this.noUsersMessage = this.root.getByText('Not shared with any users yet.', { exact: true });
  }

  async goto(projectId: number): Promise<void> {
    await this.page.goto(`/projects/${String(projectId)}/settings/share`);
  }

  /** A search result: an `option` in a `listbox`, named "<username> Click or press enter to select". */
  userOption(username: string): Locator {
    return this.root.getByRole('option', { name: new RegExp(`^${escapeRegExp(username)}\\s`) });
  }

  /** The row of a user the project is shared with. */
  sharedUser(username: string): Locator {
    return this.root
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: username, exact: true }) });
  }

  /** The permission select in a shared user's row. */
  permission(username: string): Locator {
    return this.root.getByRole('combobox', { name: `Permission for ${username}` });
  }

  /** Searches, picks the user and shares. A new share is "Read only". */
  async shareWithUser(username: string): Promise<void> {
    await this.userSearch.click();
    await this.userSearch.pressSequentially(username);
    await this.userOption(username).click();
    await this.shareWithUserButton.click();
  }

  async setPermission(username: string, permission: SharePermission): Promise<void> {
    await this.permission(username).selectOption({ label: permission });
  }
}
