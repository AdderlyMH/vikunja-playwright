// F-031 (UI accessibility, needs a browser): focus is not managed when the view changes.
// 1. Opening a task from the List view with Enter: focus is dropped (nothing has focus).
// 2. The share dialog, opened from the header's project settings menu by keyboard, closes on
//    Escape and goes back to the List view; focus lands on "Add a task…" (autofocus), not on the
//    "Open project settings menu" button that opened it.
import { chromium, type Page } from '@playwright/test';
import { createId, newUser, result, unique } from './lib.ts';
import { openPage } from './lib-browser.ts';

const describeFocus = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (element === null || element === document.body) return '(nothing: document body)';
    const name = element.getAttribute('aria-label') ?? element.textContent.trim();
    return `<${element.tagName.toLowerCase()}> "${name.slice(0, 60)}"`;
  });

const user = await newUser('a11y');
const projectId = await createId('/projects', user.token, { title: unique('project') });
const taskTitle = unique('Call the caterer');
await createId(`/projects/${String(projectId)}/tasks`, user.token, { title: taskTitle });
const browser = await chromium.launch();
let afterOpen: string;
let afterEscape: string;
try {
  const page = await openPage(browser, user);
  const main = page.getByRole('main');
  await page.goto(`/projects/${String(projectId)}`);
  const link = main.getByRole('link', { name: taskTitle, exact: true });
  await link.waitFor();
  await link.focus();
  console.log(`1. focus before Enter: ${await describeFocus(page)}`);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Title', level: 1 }).waitFor();
  afterOpen = await describeFocus(page);
  console.log(`   after Enter (${new URL(page.url()).pathname}): ${afterOpen}`);

  await page.goto(`/projects/${String(projectId)}`);
  await link.waitFor();
  const header = page.getByRole('banner', { name: 'main navigation' });
  const opener = header.getByRole('button', { name: 'Open project settings menu' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const share = header.getByRole('link', { name: 'Share', exact: true });
  await share.waitFor();
  await share.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Share this project' });
  await dialog.waitFor();
  console.log(`2. dialog open, focus: ${await describeFocus(page)}`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement !== document.body);
  afterEscape = await describeFocus(page);
  console.log(`   after Escape (${new URL(page.url()).pathname}): ${afterEscape}`);
  console.log(
    `   opener focused: ${String(await opener.evaluate((e) => e === document.activeElement))}`,
  );
} finally {
  await browser.close();
}
result(
  'F-031',
  afterOpen === '(nothing: document body)' && afterEscape.includes('<textarea>'),
  `after opening a task: ${afterOpen}; after Escape on the share dialog: ${afterEscape}`,
);
