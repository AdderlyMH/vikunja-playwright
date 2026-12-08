/**
 * Performance measurement and budgets for tests/perf/ (project `perf`, CLAUDE.md "Performance
 * tests"). Kept out of src/ui because it asserts, like src/a11y.
 *
 * `measure()` times a function n times (after warmups) with `performance.now()` in the test process,
 * so an API time is what the API client sees (request, response, Zod parse). `expectWithinBudget()`
 * compares a summary with a budget from budgets.ts and always attaches the samples as JSON, also
 * when it passes, so CI numbers can be compared with local ones.
 */
import { expect, test } from '@playwright/test';

export interface Summary {
  readonly n: number;
  readonly min: number;
  readonly median: number;
  readonly p95: number;
  readonly max: number;
  /** p95 / median: how noisy the samples are (1 = no spread). */
  readonly noise: number;
}

export interface Measured {
  readonly samples: readonly number[];
  readonly summary: Summary;
}

export interface Budget {
  readonly median?: number;
  readonly p95?: number;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** Nearest-rank percentile of sorted samples (p in 0..1). */
function percentile(sorted: readonly number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? Number.NaN;
}

export function summarize(samples: readonly number[]): Measured {
  if (samples.length === 0) throw new Error('summarize: no samples');
  const sorted = [...samples].sort((a, b) => a - b);
  const median = percentile(sorted, 0.5);
  const p95 = percentile(sorted, 0.95);
  return {
    samples: samples.map(round),
    summary: {
      n: sorted.length,
      min: round(sorted[0] ?? Number.NaN),
      median: round(median),
      p95: round(p95),
      max: round(sorted.at(-1) ?? Number.NaN),
      noise: round(median === 0 ? 1 : p95 / median),
    },
  };
}

/**
 * Runs `fn` `warmup` times untimed, then `n` times serially, timing each call in milliseconds with
 * `performance.now()`. If `fn` returns a number, that number is the sample instead (for values
 * measured inside the page, e.g. LCP).
 */
export async function measure(
  n: number,
  fn: () => Promise<unknown>,
  { warmup = 0 }: { warmup?: number } = {},
): Promise<Measured> {
  for (let i = 0; i < warmup; i++) await fn();
  const samples: number[] = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    const value = await fn();
    samples.push(typeof value === 'number' ? value : performance.now() - start);
  }
  return summarize(samples);
}

async function attach(label: string, body: object): Promise<void> {
  await test.info().attach(`perf ${label}`, {
    contentType: 'application/json',
    body: JSON.stringify(body, null, 2),
  });
}

/** Attaches a metric that is recorded but not asserted (too noisy, or no meaningful budget). */
export async function recordMetric(measured: Measured, label: string, unit = 'ms'): Promise<void> {
  await attach(label, { label, unit, asserted: false, ...measured });
}

/** Attaches per-load request logs (one array of lines per load), recorded, not asserted. */
export async function recordRequests(
  label: string,
  loads: readonly (readonly string[])[],
): Promise<void> {
  await attach(label, { label, asserted: false, loads });
}

/**
 * Fails unless the median and/or p95 are within `budget`. The message names the metric, the measured
 * median/p95, the budget and the noise; the samples are attached as JSON (pass or fail).
 */
export async function expectWithinBudget(
  measured: Measured,
  budget: Budget,
  label: string,
  unit = 'ms',
): Promise<void> {
  await attach(label, { label, unit, budget, ...measured });
  const { median, p95, noise, n } = measured.summary;
  const problems: string[] = [];
  if (budget.median !== undefined && median > budget.median) {
    problems.push(`median ${String(median)} ${unit} > budget ${String(budget.median)} ${unit}`);
  }
  if (budget.p95 !== undefined && p95 > budget.p95) {
    problems.push(`p95 ${String(p95)} ${unit} > budget ${String(budget.p95)} ${unit}`);
  }
  expect(
    problems,
    `${label} over budget (n=${String(n)}, median ${String(median)}, p95 ${String(p95)} ${unit}, ` +
      `p95/median ${String(noise)}; samples attached as "perf ${label}")`,
  ).toEqual([]);
}
