/**
 * Browser helpers for the UI accessibility reproductions (F-020 to F-031). Each script registers its
 * own throwaway user through the API (lib.ts), opens a page with Playwright's Chromium (the same
 * settings as the test projects: Desktop Chrome, en-US, UTC, service workers blocked) and runs axe
 * or checks the DOM. No test-suite code or fixtures are needed; the stack must be up.
 *
 * Run one with: node scripts/repro/f-020.ts
 */
import AxeBuilder from '@axe-core/playwright';
import { chromium, devices, type Browser, type Page } from '@playwright/test';
import { env } from '../../src/config/env.ts';
import { createId, newUser, result, unique, type ThrowawayUser } from './lib.ts';

export interface AxeNode {
  readonly target: string;
  readonly html: string;
  readonly summary: string;
}

export interface AxeViolation {
  readonly id: string;
  readonly impact: string | null;
  readonly tags: readonly string[];
  readonly nodes: readonly AxeNode[];
}

/** Opens a page; with a user, their JWT is put into localStorage before the app loads. */
export async function openPage(browser: Browser, user: ThrowawayUser | null): Promise<Page> {
  const context = await browser.newContext({
    ...devices['Desktop Chrome'],
    baseURL: env.baseUrl,
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  if (user !== null) {
    await context.addInitScript((token) => {
      localStorage.setItem('token', token);
    }, user.token);
  }
  return context.newPage();
}

/** Runs only `rules` and returns their violations (all of a rule's nodes). */
export async function axeRules(page: Page, rules: readonly string[]): Promise<AxeViolation[]> {
  const results = await new AxeBuilder({ page }).withRules([...rules]).analyze();
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact ?? null,
    tags: violation.tags.filter((tag) => tag.startsWith('wcag') || tag === 'best-practice'),
    nodes: violation.nodes.map((node) => ({
      target: String(node.target[0] ?? ''),
      html: node.html.replace(/\s+/g, ' ').slice(0, 160),
      summary: (node.failureSummary ?? '').replace(/\s+/g, ' '),
    })),
  }));
}

export function printViolations(state: string, violations: readonly AxeViolation[]): void {
  console.log(`\n[${state}]`);
  if (violations.length === 0) console.log('  (no violations for these rules)');
  for (const violation of violations) {
    console.log(
      `  ${violation.id} | impact ${violation.impact ?? '-'} | ${violation.tags.join(',')} | ${String(violation.nodes.length)} node(s)`,
    );
    for (const node of violation.nodes) {
      console.log(`    - ${node.target}\n      ${node.html}\n      ${node.summary}`);
    }
  }
}

/** A project with three tasks, the first with a due date, as the axe tests seed it. */
export async function seedThreeTasks(token: string): Promise<{ projectId: number; last: string }> {
  const projectId = await createId('/projects', token, { title: unique('project') });
  await createId(`/projects/${String(projectId)}/tasks`, token, {
    title: unique('Book the venue'),
    due_date: '2027-02-15T12:00:00Z',
  });
  await createId(`/projects/${String(projectId)}/tasks`, token, {
    title: unique('Send the invites'),
  });
  const last = unique('Order the catering');
  await createId(`/projects/${String(projectId)}/tasks`, token, { title: last });
  return { projectId, last };
}

export interface AxeRepro {
  /** Finding id, e.g. 'F-022'. */
  readonly id: string;
  readonly rules: readonly string[];
  /** Whether the state needs a logged-in user. */
  readonly loggedIn: boolean;
  /** The states to scan: a name and how to open it (wait for its content before returning). */
  readonly states: readonly {
    name: string;
    open: (page: Page, user: ThrowawayUser | null) => Promise<void>;
  }[];
  /** True if the violations of one state show the finding. */
  readonly reproduced: (violations: readonly AxeViolation[]) => boolean;
  readonly detail: string;
}

/** Scans each state with `rules`, prints every node, and ends with REPRODUCED if all states do. */
export async function runAxeRepro(repro: AxeRepro): Promise<void> {
  const user = repro.loggedIn ? await newUser('a11y') : null;
  const browser = await chromium.launch();
  const outcomes: boolean[] = [];
  try {
    for (const state of repro.states) {
      const page = await openPage(browser, user);
      await state.open(page, user);
      const violations = await axeRules(page, repro.rules);
      printViolations(state.name, violations);
      outcomes.push(repro.reproduced(violations));
      await page.context().close();
    }
  } finally {
    await browser.close();
  }
  result(repro.id, outcomes.length > 0 && outcomes.every(Boolean), repro.detail);
}

/** Nodes of `rule` whose HTML contains `fragment`. */
export function nodesOf(
  violations: readonly AxeViolation[],
  rule: string,
  fragment = '',
): readonly AxeNode[] {
  return (violations.find((violation) => violation.id === rule)?.nodes ?? []).filter((node) =>
    node.html.includes(fragment),
  );
}
