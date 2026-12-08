/**
 * Accessibility scans with axe-core (`@axe-core/playwright`), for tests/ui/a11y/.
 *
 * `scan()` runs axe on the page (or one element) and returns the violations as plain data.
 * `expectViolations()` compares them with the violations already recorded in docs/findings.md and
 * fails on anything new, on more or fewer nodes than recorded, and on a recorded violation that is
 * gone (so a fixed app fails the test and the finding gets closed).
 *
 * Kept out of src/ui on purpose: page objects never assert, and this module does.
 *
 * Nothing is excluded and no rule is disabled. The probe (2026-12-07) found no axe false positive.
 * If one ever shows up, add the narrowest `exclude()` selector here with the reason next to it, and
 * the same reason in CLAUDE.md "Accessibility tests"; never `disableRules`.
 *
 * "Needs review" results (`incomplete`, e.g. a contrast whose background axe cannot determine) are
 * attached but never asserted: axe itself cannot decide them.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { finding } from '../fixtures/index.ts';

/** WCAG 2.0, 2.1 and 2.2 A/AA rules plus axe's best practices. */
export const AXE_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
] as const;

export type FindingId = `F-${string}`;

export interface A11yViolation {
  readonly id: string;
  readonly impact: string | null;
  /** The WCAG and best-practice tags of the rule, e.g. `wcag2aa`, `wcag143`. */
  readonly tags: readonly string[];
  readonly help: string;
  readonly helpUrl: string;
  readonly nodes: number;
  /** The first target selector of each node (axe's own, for reading a failure; never asserted). */
  readonly targets: readonly string[];
  /** Each node's HTML (shortened) and axe's failure summary, for the attachment. */
  readonly failures: readonly string[];
}

export interface A11yScan {
  readonly url: string;
  /** Description of the scanned element, or null for the whole page. */
  readonly scope: string | null;
  readonly violations: readonly A11yViolation[];
  /** "Needs review" results by rule id and node count. Attached, never asserted. */
  readonly incomplete: Readonly<Record<string, number>>;
}

/** Recorded violations of one scan: rule id → the finding(s) it belongs to and its exact node count. */
export type KnownViolations = Readonly<
  Record<string, { readonly finding: FindingId | readonly FindingId[]; readonly nodes: number }>
>;

const SCOPE_ATTRIBUTE = 'data-a11y-scan-scope';
let scopeCounter = 0;

/**
 * Waits until no finite CSS animation or transition is running. Colour contrast is computed from the
 * colours at that moment, and the task view fades its Priority and Due Date columns in
 * (`flash-background-enter-active`, seen mid-transition in 1 of 3 probe runs). Infinite animations
 * (the CSS spinner) are ignored, or a loading state could never be scanned.
 */
async function animationsSettled(page: Page): Promise<void> {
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
 * Runs axe with `AXE_TAGS` on the page, or only inside `scope` (which must match exactly one
 * element). Call it once the state under test is shown (assert on its content first); it also waits
 * for running CSS transitions to end.
 */
export async function scan(page: Page, options: { scope?: Locator } = {}): Promise<A11yScan> {
  await animationsSettled(page);
  const builder = new AxeBuilder({ page }).withTags([...AXE_TAGS]);
  let marker: string | null = null;
  if (options.scope !== undefined) {
    // AxeBuilder.include() takes CSS, not a Locator: mark the element for the run, then unmark it.
    marker = `scope-${String(++scopeCounter)}`;
    await options.scope.evaluate(
      (element, [name, value]) => {
        element.setAttribute(name, value);
      },
      [SCOPE_ATTRIBUTE, marker] as const,
    );
    builder.include(`[${SCOPE_ATTRIBUTE}="${marker}"]`);
  }
  try {
    const results = await builder.analyze();
    return {
      url: new URL(page.url()).pathname,
      scope: options.scope === undefined ? null : options.scope.toString(),
      violations: results.violations
        .map((violation): A11yViolation => ({
          id: violation.id,
          impact: violation.impact ?? null,
          tags: violation.tags.filter((tag) => tag.startsWith('wcag') || tag === 'best-practice'),
          help: violation.help,
          helpUrl: violation.helpUrl,
          nodes: violation.nodes.length,
          targets: violation.nodes.map((node) => String(node.target[0] ?? '')),
          failures: violation.nodes.map(
            (node) =>
              `${node.html.slice(0, 200)} :: ${(node.failureSummary ?? '').replace(/\s+/g, ' ')}`,
          ),
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      incomplete: Object.fromEntries(
        results.incomplete.map((result) => [result.id, result.nodes.length]),
      ),
    };
  } finally {
    if (marker !== null && options.scope !== undefined) {
      await options.scope.evaluate((element, name) => {
        element.removeAttribute(name);
      }, SCOPE_ATTRIBUTE);
    }
  }
}

const findingIds = (entry: KnownViolations[string]): readonly FindingId[] =>
  typeof entry.finding === 'string' ? [entry.finding] : entry.finding;

/**
 * Asserts that `result` has exactly the `known` violations: the same rule ids with the same node
 * counts. Fails, listing every difference, on:
 * - a violation that is not in `known` (new: record it in docs/findings.md first);
 * - a known violation with more nodes than recorded (it got worse);
 * - a known violation with fewer nodes than recorded (partly fixed: lower the count);
 * - a known violation that is gone (fixed: close the finding, remove it from `known`).
 *
 * Adds a `finding('F-0xx')` annotation for every finding in `known` and attaches the whole scan
 * (with `known`) as JSON, also when the assertion passes.
 */
export async function expectViolations(result: A11yScan, known: KnownViolations): Promise<void> {
  const info = test.info();
  const ids = [...new Set(Object.values(known).flatMap(findingIds))].sort();
  for (const id of ids) {
    const annotation = finding(id);
    const present = info.annotations.some(
      (existing) =>
        existing.type === annotation.type && existing.description === annotation.description,
    );
    if (!present) info.annotations.push(annotation);
  }
  const label = result.scope === null ? result.url : `${result.url} ${result.scope}`;
  await info.attach(`axe ${label}`, {
    contentType: 'application/json',
    body: JSON.stringify({ ...result, known }, null, 2),
  });

  const problems: string[] = [];
  for (const violation of result.violations) {
    const entry = known[violation.id];
    const where = `e.g. ${violation.targets[0] ?? '?'}; ${violation.helpUrl}`;
    if (entry === undefined) {
      problems.push(
        `new: ${violation.id} (${violation.impact ?? 'no impact'}, ${String(violation.nodes)} node(s)) ${where}`,
      );
    } else if (violation.nodes > entry.nodes) {
      problems.push(
        `worse: ${violation.id} has ${String(violation.nodes)} node(s), ${String(entry.nodes)} recorded in ${findingIds(entry).join(', ')}; ${where}`,
      );
    } else if (violation.nodes < entry.nodes) {
      problems.push(
        `partly fixed: ${violation.id} has ${String(violation.nodes)} node(s), ${String(entry.nodes)} recorded in ${findingIds(entry).join(', ')}: lower the recorded count`,
      );
    }
  }
  const reported = new Set(result.violations.map((violation) => violation.id));
  for (const [id, entry] of Object.entries(known)) {
    if (!reported.has(id)) {
      problems.push(
        `fixed: ${id} is no longer reported: close ${findingIds(entry).join(', ')} in docs/findings.md and remove it from the known list`,
      );
    }
  }
  expect(problems, `axe violations on ${label} differ from the recorded ones`).toEqual([]);
}
