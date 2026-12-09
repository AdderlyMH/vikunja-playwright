# Case study: the create-task flake

One UI test, `tests/ui/tasks/create-task.spec.ts`, failed now and then. This page follows it from
the first symptom to a fix that holds, and says what the evidence does and does not show.

## Symptom

The test opens an empty project's List view, types a title into "Add a task…", presses Enter and
expects the new task's link. It failed once under 6 workers and three repeats: the save returned 2xx,
but the link did not appear within 5 s.

## Measure

- **Whole suite (Phase 7.1):** `npm test` with `--retries=0 --repeat-each=5`, three shuffle seeds,
  89 tests × 5 × 3 = **1,335 runs, 0 failures.** A rare flake can hide in a run of that size.
- **The one test (Phase 7.2):** `create-task.spec.ts` alone, `--repeat-each=300 --workers=6
--retries=0`: **5 of 300 failed (1.7 %).** All five failed at the same assertion. In every failing
  trace the List's first `GET /projects/{id}/views/{view}/tasks` had started before Enter, its answer
  arrived within 13 ms of the create's 201, and the page then showed "This project is currently
  empty."

## Stress

The `chromium` project ×3 on 12 workers (twice the logical CPUs, on purpose): **8 of 105 failed.**
Every trace showed a 5 s assertion or the 30 s test timeout running out while requests were slow or
not yet sent. None showed a wrong state. These are labelled **environment** (CPU starvation), not
product, and nothing in the suite was changed for them.

## Root cause: two layers

1. **Product bug ([F-033](findings.md#f-033)).** "Add a task…" accepts input while the List's first
   task request is in flight. A task added in that window is created but never shown: while the load
   is pending the List shows its spinner, not the task, and when the load's answer (produced before
   the create) arrives, the List renders that older state. A reload shows the task.
2. **Test synchronization gap.** `ProjectTasksPage.goto` waited only for the page's `load` event, and
   `addTask` typed at once, so the test could act inside that window.

## Proof

The order was forced so it no longer depends on timing. A new mock helper, `mocks.holdResponse`,
sends the List's first task request to the backend at once, keeps the real answer (the empty
project), and delivers it unchanged only after the create's 201. The regression spec
`tests/ui/mocked/stale-list-overwrite.spec.ts` failed **20 of 20** at its last assertion: the task
was stored but not listed. `node scripts/repro/f-033.ts` shows the same thing outside the suite and
prints `REPRODUCED`.

The existing `mocks.hold` could not prove this. It holds the request _before_ it reaches the backend,
so after release the backend answers from its current state, which already contains the new task: a
repro built on it would pass and wrongly "disprove" the theory.

The spec asserts the correct behaviour and is marked as an expected failure with `finding('F-033')`,
so it flips once the app is fixed.

## Fix

`ProjectTasksPage.goto` now registers a wait for the List's first view-tasks answer before navigating
and, on a 2xx, waits for the list to render (the empty state or a task's done checkbox, through
user-facing locators). A non-2xx or failed answer returns at once, so failure tests still assert the
failure UI themselves. Four callers opt out with `{ waitForList: false }`: three hold that request on
purpose and one is redirected to `/login` before the List loads. No timeout, assertion or budget was
changed (commits `bd993f0`, `544837b`).

## Result

The same command as in Phase 7.2, unchanged: **0 of 300 failed.** If nothing had changed, a 1.7 %
failure rate would give 0 of 300 only about 0.6 % of the time; 0 of 300 also puts the remaining rate
below about 1 % at 95 % confidence. The full suite then passed (90 tests, including the expected
failure).

## What I would still not claim

- **Durations.** The test ran faster after the fix, but the run before it came right after a Docker
  Desktop restart, so the speed-up cannot be credited to the fix.
- **A trend.** One green CI run after the merge shows the fix works there once. It is not a trend;
  the nightly strict run is where a remaining flake would show.
