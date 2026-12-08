/**
 * Browser metrics read inside the page (no new dependency): Navigation and Resource Timing,
 * PerformanceObserver for LCP and CLS, and a MutationObserver for "first render" of a known text.
 * No assertions and no CSS selectors: a render is detected by text, as in `untilShown()`.
 */
import type { BrowserContext, Page } from '@playwright/test';

export interface LoadMetrics {
  /** Navigation start → DOMContentLoaded end, ms. */
  readonly dcl: number;
  /** Navigation start → load event end, ms. */
  readonly load: number;
  /** Largest Contentful Paint (last candidate when read), ms. */
  readonly lcp: number;
  /** Cumulative Layout Shift without shifts after input. */
  readonly cls: number;
  /** Encoded (on-the-wire body) bytes of the document and every resource. */
  readonly bytes: number;
  /** The document plus every resource request. */
  readonly requests: number;
  /** Navigation start → first node containing `renderText` added, ms. */
  readonly firstRender: number;
  /**
   * Last response of the view's API request (`apiPath`) → first render, ms. NaN without one. One
   * CI load gave −12.4 ms (detail); cause not established: 110 local loads were all positive with one
   * matching request (CLAUDE.md "Performance tests"). `apiResponses` is recorded to tell.
   */
  readonly apiToRender: number;
  /** How many resource entries matched `apiPath` (expected: 1). */
  readonly apiResponses: number;
}

export interface LoadObserverOptions {
  /** A text the view renders once its data is shown, e.g. a seeded task title. */
  readonly renderText: string;
  /** Regex source for the pathname of the view's API request; '' for a page without one. */
  readonly apiPath: string;
}

interface PerfState {
  lcp: number;
  cls: number;
  firstRender: number;
  renderText: string;
  apiPath: string;
}

/**
 * Installs the observers in every page of `context`, before any page script runs. Call before
 * `context.newPage()`; one context per load keeps the cache cold.
 */
export async function installLoadObservers(
  context: BrowserContext,
  options: LoadObserverOptions,
): Promise<void> {
  await context.addInitScript(({ renderText, apiPath }) => {
    const state: PerfState = { lcp: 0, cls: 0, firstRender: 0, renderText, apiPath };
    (window as unknown as { __perf: PerfState }).__perf = state;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) state.lcp = entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) state.cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
    const observer = new MutationObserver((records) => {
      const shown = records.some((record) =>
        [...record.addedNodes].some((node) => node.textContent?.includes(renderText) === true),
      );
      if (shown && state.firstRender === 0) {
        state.firstRender = performance.now();
        observer.disconnect();
      }
    });
    document.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }, options);
}

/**
 * Waits until the load event has ended and the render text has appeared, then reads the metrics.
 * LCP is read at that point (no input has happened, so it is the latest candidate).
 */
export async function readLoadMetrics(page: Page): Promise<LoadMetrics> {
  await page.waitForFunction(() => {
    const state = (window as unknown as { __perf?: PerfState }).__perf;
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return (
      state !== undefined && state.firstRender > 0 && nav !== undefined && nav.loadEventEnd > 0
    );
  });
  return page.evaluate(() => {
    const state = (window as unknown as { __perf: PerfState }).__perf;
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const pattern = state.apiPath === '' ? null : new RegExp(state.apiPath);
    const apiEnds = resources
      .filter((entry) => pattern?.test(new URL(entry.name).pathname) === true)
      .map((entry) => entry.responseEnd);
    return {
      dcl: nav?.domContentLoadedEventEnd ?? Number.NaN,
      load: nav?.loadEventEnd ?? Number.NaN,
      lcp: state.lcp,
      cls: state.cls,
      bytes: (nav?.encodedBodySize ?? 0) + resources.reduce((sum, r) => sum + r.encodedBodySize, 0),
      requests: resources.length + 1,
      firstRender: state.firstRender,
      apiToRender: apiEnds.length === 0 ? Number.NaN : state.firstRender - Math.max(...apiEnds),
      apiResponses: apiEnds.length,
    };
  });
}

/**
 * Arms an in-page timer: from the next Enter keydown (capture phase) to the first added node that
 * contains `text`. Returns a reader for the duration in ms; it waits until both have happened.
 * Taken in the page, so Playwright's polling interval is not part of the number.
 */
export async function armEnterToText(page: Page, text: string): Promise<() => Promise<number>> {
  await page.evaluate((wanted) => {
    const timer = { start: 0, end: 0 };
    (window as unknown as { __enterToText: typeof timer }).__enterToText = timer;
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter' && timer.start === 0) timer.start = performance.now();
      },
      true,
    );
    const observer = new MutationObserver((records) => {
      const shown = records.some((record) =>
        [...record.addedNodes].some((node) => node.textContent?.includes(wanted) === true),
      );
      if (shown && timer.start > 0 && timer.end === 0) {
        timer.end = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }, text);
  return async () => {
    await page.waitForFunction(() => {
      const timer = (window as unknown as { __enterToText?: { start: number; end: number } })
        .__enterToText;
      return timer !== undefined && timer.end > 0;
    });
    return page.evaluate(() => {
      const timer = (window as unknown as { __enterToText: { start: number; end: number } })
        .__enterToText;
      return timer.end - timer.start;
    });
  };
}
