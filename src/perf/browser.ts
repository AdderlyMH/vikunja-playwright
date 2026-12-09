/**
 * Browser metrics read inside the page (no new dependency): Navigation and Resource Timing,
 * PerformanceObserver for LCP and CLS, and a MutationObserver for "first render" of a known text.
 * No assertions and no CSS selectors: a render is detected by text, as in `untilShown()`.
 */
import type { BrowserContext, Page, Request } from '@playwright/test';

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
   * First response of the view's API request (`apiPath`) → first render, ms. NaN without one. The
   * first, not the last: on CI the detail page sometimes sends an identical second GET after it has
   * rendered from the first (cause unknown, never a write), and timing from that one went negative
   * (CLAUDE.md "Performance tests"). `apiResponses` counts the matches; the detail test also logs
   * each request (`logApiRequests`).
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
      apiToRender: apiEnds.length === 0 ? Number.NaN : state.firstRender - Math.min(...apiEnds),
      apiResponses: apiEnds.length,
    };
  });
}

/**
 * Logs every request of `page` whose pathname matches `pathPattern` (regex source), any method, as
 * `<method> <path+query> <status|failed|pending> +<ms>` (ms from this call to the request). Resource
 * Timing has no method, so this tells a re-fetch (GET) from a write on open. Call before `goto`.
 */
export function logApiRequests(page: Page, pathPattern: string): () => string[] {
  const pattern = new RegExp(pathPattern);
  const start = Date.now();
  const entries: { request: Request; line: string; outcome: string }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!pattern.test(url.pathname)) return;
    const line = `${request.method()} ${url.pathname}${url.search}`;
    entries.push({ request, line, outcome: `pending +${String(Date.now() - start)}ms` });
  });
  const settle = (request: Request, status: string): void => {
    const entry = entries.find((candidate) => candidate.request === request);
    if (entry !== undefined) entry.outcome = entry.outcome.replace('pending', status);
  };
  page.on('response', (response) => {
    settle(response.request(), String(response.status()));
  });
  page.on('requestfailed', (request) => {
    settle(request, 'failed');
  });
  return () => entries.map((entry) => `${entry.line} ${entry.outcome}`);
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
