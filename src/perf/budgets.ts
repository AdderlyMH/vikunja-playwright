/**
 * Performance budgets, derived from local measurements by one rule (CLAUDE.md "Performance tests"):
 *
 *   median budget = max(FACTOR × measured median, floor.median)
 *   p95 budget    = max(FACTOR × measured p95,    floor.p95)
 *
 * Measured: 2026-12-08 on the local Docker stack (Windows 11, Docker Desktop, AMD Ryzen 5 7535HS,
 * 12 logical CPUs, Docker VM 15 GiB), serial, Chromium 1280 × 720. API: worst median and worst p95 of
 * 3 rounds of 30 samples (5 warmups each). Browser: 10 cold loads each.
 *
 * Budgets are checked against these local numbers only, until CI numbers exist. Never raise a value
 * to make a failing run pass: a CI run that is slower is data, not a reason to tune.
 */
import type { Budget } from './index.ts';

export const FACTOR = 3;

export interface BudgetSource {
  /** What was measured locally (ms, bytes, a count or a CLS score). */
  readonly measured: { readonly median: number; readonly p95: number };
  /** The absolute floor; the reason is on the floor constant. */
  readonly floor: { readonly median: number; readonly p95: number };
}

/**
 * API floor: a localhost request with a Zod parse takes 6-16 ms here, so 3 × that is 18-48 ms, less
 * than one GC pause or Docker scheduling hiccup on a shared 4-vCPU CI runner. 50 / 150 ms still
 * catches a 5× regression of every call and is far below anything a user notices.
 */
export const API_FLOOR = { median: 50, p95: 150 } as const;
/**
 * Page timing floor (DOMContentLoaded, load, LCP): JavaScript parsing on a CI runner is typically
 * 2-3× slower than this laptop. 500 / 1000 ms stays well inside the 2.5 s "good" LCP threshold.
 */
export const PAGE_FLOOR = { median: 500, p95: 1000 } as const;
/**
 * Render floor (last view API response → first task text added; Enter → new task shown): 30-100 ms
 * here, scripting-bound, so the CI slowdown applies fully. 200 / 400 ms is still under the 0.5 s
 * at which an interaction stops feeling immediate.
 */
export const RENDER_FLOOR = { median: 200, p95: 400 } as const;
/** CLS floor: 0.1 is the web-vitals "good" threshold; a measured 0 would otherwise give budget 0. */
export const CLS_FLOOR = { median: 0.1, p95: 0.1 } as const;
/** Bytes and request counts were identical in every load (no noise), so no floor. */
export const NO_FLOOR = { median: 0, p95: 0 } as const;

export function budgetFor({ measured, floor }: BudgetSource): Budget {
  const ceil = (value: number): number => Math.ceil(value * 1000) / 1000;
  return {
    median: Math.max(ceil(FACTOR * measured.median), floor.median),
    p95: Math.max(ceil(FACTOR * measured.p95), floor.p95),
  };
}

const api = (median: number, p95: number): BudgetSource => ({
  measured: { median, p95 },
  floor: API_FLOOR,
});

/** API calls, ms. Measured median / p95 (worst of 3 rounds) → budget via budgetFor(). */
export const API_SOURCES = {
  login: api(106.2, 108.8), // → 319 / 327 (bcrypt-style password check dominates)
  listProjects: api(6.6, 8.0), // → floor 50 / 150
  listTasks3: api(8.0, 9.2), // → floor 50 / 150
  listTasks200: api(9.1, 11.3), // page 1 of 4 (per_page 50) → floor 50 / 150
  createTask: api(13.2, 21.7), // → floor 50 / 150
  readTask: api(6.2, 8.3), // → floor 50 / 150
  patchTask: api(16.1, 18.0), // → floor 50 / 150
} as const satisfies Record<string, BudgetSource>;

const page = (median: number, p95: number): BudgetSource => ({
  measured: { median, p95 },
  floor: PAGE_FLOOR,
});
const render = (median: number, p95: number): BudgetSource => ({
  measured: { median, p95 },
  floor: RENDER_FLOOR,
});
const exact = (value: number): BudgetSource => ({
  measured: { median: value, p95: value },
  floor: NO_FLOOR,
});
const cls = (median: number, p95: number): BudgetSource => ({
  measured: { median, p95 },
  floor: CLS_FLOOR,
});

/**
 * Browser load metrics per page, 10 cold loads each. Units: ms, except bytes (encoded transfer of
 * the document and all resources) and requests (count). Values in comments are the budgets.
 */
export const PAGE_SOURCES = {
  login: {
    dcl: page(132.5, 205.1), // → 500 / 1000
    load: page(190.7, 275.4), // → 573 / 1000
    lcp: page(200, 276), // → 600 / 1000
    bytes: exact(758_279), // → 2 274 837
    requests: exact(61), // → 183
  },
  list3: {
    dcl: page(132.8, 171.3), // → 500 / 1000
    load: page(166.6, 209.3), // → 500 / 1000
    lcp: page(312, 364), // → 936 / 1092
    cls: cls(0, 0), // → 0.1 / 0.1
    bytes: exact(886_012), // → 2 658 036
    requests: exact(92), // → 276
    apiToRender: render(30.5, 37), // → 200 / 400
  },
  list50: {
    dcl: page(133, 160.2), // → 500 / 1000
    load: page(168.5, 195.6), // → 506 / 1000
    lcp: page(316, 352), // → 948 / 1056
    cls: cls(0, 0), // → 0.1 / 0.1
    bytes: exact(833_742), // → 2 501 226
    requests: exact(91), // → 273
    apiToRender: render(73.7, 80.2), // → 222 / 400
  },
  detail: {
    dcl: page(144.1, 163), // → 500 / 1000
    load: page(186.6, 207.4), // → 560 / 1000
    lcp: page(376, 428), // → 1128 / 1284
    cls: cls(0.047, 0.047), // → 0.141 / 0.141
    bytes: exact(1_010_271), // → 3 030 813
    requests: exact(102), // → 306
    apiToRender: render(87.3, 99.1), // → 262 / 400
  },
} as const satisfies Record<string, Record<string, BudgetSource>>;

/** Enter in "Add a task…" → the new task's title added to the page, measured in the page. */
export const ADD_TASK_SOURCE = render(43.8, 55); // → 200 / 400
