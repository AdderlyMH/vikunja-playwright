# Technical guide

The technical part of the former root README, moved here so the [README](../README.md) can stay
short and plain. Nothing was dropped; only headings and links changed.

## For reviewers: where the engineering decisions live

- [CLAUDE.md](../CLAUDE.md): the working rules of the repo and the reasons behind them. Stack and
  pinning, data reset rules, the API and UI test layers, every fallback locator and why, mocked
  tests, accessibility, visual and performance tests (with the measured numbers behind each
  budget), CI and the nightly run, and the "Known unknowns" list (open and resolved questions).
- [docs/findings.md](findings.md): 33 spec-vs-reality findings, each with a severity, the user
  impact, the tests that cover it and a repro script in `scripts/repro/`.
- [docs/flaky-test-case-study.md](flaky-test-case-study.md): one flaky test from symptom to root
  cause (an app race, F-033) and a fix, with what the evidence does and does not show.
- `specs/`: the UI test plans the tests were generated from.

## What it covers

Counts from `npx playwright test --list --project=<name>` on this commit.

| Type           | Where                                                             | Tests              | Project    |
| -------------- | ----------------------------------------------------------------- | ------------------ | ---------- |
| API (v2)       | `tests/api/`                                                      | 40                 | `api`      |
| UI, real app   | `tests/ui/` (+ `tests/seed.spec.ts`)                              | 35                 | `chromium` |
| Accessibility  | `tests/ui/a11y/` (axe-core, keyboard, ARIA)                       | 18 of the 35 above | `chromium` |
| Mocked network | `tests/ui/mocked/` (`page.route`, offline, HAR)                   | 15                 | `mocked`   |
| Visual         | `tests/visual/` (rendered in a pinned Playwright image)           | 6                  | `visual`   |
| Performance    | `tests/perf/` (API and browser budgets); k6 scripts in `perf/k6/` | 13                 | `perf`     |

`npm test` runs `api`, `chromium` and `mocked`: 90 tests. With `visual` and `perf`, 109.

## Highlights

- **Flaky-test case study:** a 1.7 % flake (5 of 300 runs) traced to an app race, fixed in the page
  object, then 0 of 300: [docs/flaky-test-case-study.md](flaky-test-case-study.md).
- **Findings log:** 33 spec-vs-reality findings (0 High, 12 Medium, 18 Low, 3 Info), each with a
  script in `scripts/repro/`: [docs/findings.md](findings.md).
- **Expected failure for F-033:**
  [tests/ui/mocked/stale-list-overwrite.spec.ts](../tests/ui/mocked/stale-list-overwrite.spec.ts)
  asserts the correct behaviour and is marked `test.fail()` until the app shows a task added during
  the List's first load ([F-033](findings.md#f-033), repro `node scripts/repro/f-033.ts`).
- **Live report:** the merged HTML report of the latest `main` run,
  <https://adderlymh.github.io/vikunja-playwright/>.

## Running it locally

Prerequisites: Node.js 24 (`.nvmrc`; `engines.node` is `>=24`) and Docker with Compose. The
README has a [step-by-step guide for Windows 11](../README.md#run-it-yourself-from-zero).

```sh
npm ci                  # also sets core.hooksPath=.githooks
npx playwright install chromium
cp .env.example .env    # fill VIKUNJA_SERVICE_SECRET, VIKUNJA_TESTING_TOKEN, VIKUNJA_DB_PASSWORD
npm run stack:up        # docker compose up -d, then wait for Vikunja on 127.0.0.1
npm test
```

Generate each secret with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Global setup wipes
the data at the start of every run.

| Script                | Command                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `npm test`            | `playwright test --pass-with-no-tests --project=api --project=chromium --project=mocked` |
| `npm run test:api`    | `playwright test --project=api`                                                          |
| `npm run test:real`   | `playwright test --project=api --project=chromium`                                       |
| `npm run test:mocked` | `playwright test --project=mocked`                                                       |
| `npm run test:visual` | `node scripts/visual-docker.mjs`                                                         |
| `npm run test:perf`   | `playwright test --project=perf`                                                         |
| `npm run stack:up`    | `docker compose up -d && node scripts/wait-for-vikunja.ts`                               |
| `npm run stack:down`  | `docker compose down`                                                                    |
| `npm run reset`       | `node scripts/reset-data.ts`                                                             |
| `npm run reset:hard`  | `docker compose down -v && npm run stack:up`                                             |
| `npm run lint`        | `eslint . --max-warnings=0`                                                              |
| `npm run typecheck`   | `tsc -p . && tsc -p perf/k6`                                                             |
| `npm run check:tests` | `node scripts/check-test-integrity.mjs`                                                  |

k6 load scripts: `npm run perf:k6:smoke`, `perf:k6:load`, `perf:k6:mix` (`node scripts/k6-docker.mjs <scenario>`).

Locally the config uses only the `list` reporter, so `npm test` writes no HTML report. Add one for a
run with `npm test -- --reporter=list,html`, then open it with `npx playwright show-report`.

## CI

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml), on every pull request and every push to `main`:

- `lint`: lint, typecheck, format check, test-integrity check.
- `test`: `npm test` in 2 shards, each with its own Vikunja stack; `report` merges the shards' blob
  reports into one HTML report (artifact). `stack`, the required check, passes only if `lint` and
  every shard pass.
- `visual` and `perf`: separate jobs, not required.
- On `main` only, `pages` publishes the merged report to GitHub Pages.

[`.github/workflows/nightly.yml`](../.github/workflows/nightly.yml), daily at 08:17 UTC
(`cron: '17 8 * * *'`) and on manual dispatch: `npm test` in 2 shards with `--retries=0
--repeat-each=3 --shuffle=<seed>`, one seed for both shards. Not a required check.

Job-by-job details (timeouts, artifacts, retention, what the published report contains) are in
[CLAUDE.md, "CI"](../CLAUDE.md#ci).

## Project layout

```
src/        API client and contracts, fixtures, page objects (src/ui), a11y and perf helpers
tests/      api, ui (incl. a11y, mocked), visual, perf, plus the planner seed
specs/      UI test plans (Markdown)
docs/       findings log, the flaky-test case study and this guide
scripts/    stack wait, data reset, Docker runners for visual and k6, repro scripts, CI helpers
perf/k6/    k6 load scripts (TypeScript)
openapi/    the OpenAPI spec fetched from the pinned container
.github/    CI and nightly workflows
.githooks/  pre-commit: secret scan, test-integrity check, lint, format
```

## Known limitations

- F-009 and F-011 (500 "database is locked") occur only with SQLite and cannot be reproduced on the
  PostgreSQL test stack ([findings](findings.md#f-009)).
- F-016 to F-019 were observed with failures forced through `page.route` or offline mode, and F-033
  with a forced order: they show how the UI handles an answer, not that the server sends it
  ([findings](findings.md)).
- The flake fix is shown by 0 of 300 local runs and one green CI run, not by a trend; durations
  before and after are not comparable
  ([case study](flaky-test-case-study.md#what-i-would-still-not-claim)).
