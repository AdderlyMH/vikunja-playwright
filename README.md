# vikunja-playwright

[![CI](https://github.com/AdderlyMH/vikunja-playwright/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AdderlyMH/vikunja-playwright/actions/workflows/ci.yml)
[![Nightly (strict)](https://github.com/AdderlyMH/vikunja-playwright/actions/workflows/nightly.yml/badge.svg)](https://github.com/AdderlyMH/vikunja-playwright/actions/workflows/nightly.yml)

Automated tests for [Vikunja](https://vikunja.io), an open-source to-do and project app, written
with Playwright and TypeScript as a QA portfolio project.

## In 30 seconds

- I built this to show how I test a real web app end to end: its API (the way other programs talk to it), its screens, its failure
  handling, its accessibility, its look and its speed.
- The app runs on my machine, and in CI (a server that runs the tests on every change), in a fixed version, so every run tests the same thing.
- There are **109 automated tests**. 90 run on every change; 19 more (visual and performance)
  run separately.
- They found **33 problems** ("findings"): places where the app does not do what its documentation
  says, and accessibility problems for users. 12 are rated medium, 18 low, 3 informational, none
  high.
- One test failed in **5 of 300** runs. I traced it to a real bug in the app, made the test wait
  correctly, and it then passed **300 of 300**.
- The latest results are online: <https://adderlymh.github.io/vikunja-playwright/>.

## What each kind of test protects

- **API tests (40):** the API is the app's back door that other programs use. If login,
  projects, tasks, labels, permissions or sharing broke there, every app built on it would break,
  and one user might see another user's data.
- **Everyday use in a real browser (17):** login, creating, editing and completing tasks,
  filters, the Kanban board and sharing a project. A customer who can't log in or save a task
  can't do anything else.
- **Accessibility (18):** automated scans, keyboard-only use and screen-reader structure. If
  these break, people who use a keyboard or a screen reader can't use the app, and the business
  risks failing accessibility rules.
- **Network failures, simulated (15):** what the user sees when the server errors, the
  connection drops or the session expires. Without these, a failed save could look like a
  successful one, and work is lost.
- **Visual (6):** screenshots compared pixel by pixel with approved ones. They catch a page
  that still works but looks broken.
- **Performance (13, plus k6 load scripts):** time budgets for the API and for page loads. They
  catch a release that makes the app slow before users feel it.

## Results I got

- **Latest run:** the CI run on `main` for commit `bc26e3e` (2026-12-13, UTC) checked all 90 tests: 90 as expected,
  0 unexpected, 0 flaky ([live report](https://adderlymh.github.io/vikunja-playwright/)).
- **Findings:** a finding is a place where the app does something different from its
  documentation, or a problem for users, written down with its impact and a small script that
  shows it again. There are 33: 0 high, 12 medium, 18 low, 3 info
  ([findings log](docs/findings.md)).
- **The flaky test:** one test failed in 5 of 300 runs. Its traces showed that the app hides a
  task added while the page is still loading (F-033). I fixed the test to wait for the page to
  finish loading: 0 of 300 failed after that
  ([case study](docs/flaky-test-case-study.md)).
- **The test meant to fail:** one test checks the correct behaviour for F-033. It is marked as an
  expected failure: a test that is meant to fail until the app is fixed, so the bug stays visible.
  When the app is fixed, that test will report an unexpected pass, and I'll remove the mark.
- **What green means:** every check passed against this app version on this setup. It does not
  mean the app has no bugs: the tests cover chosen paths in one browser (Chromium), and see
  [Known limits](#known-limits).

## Run it yourself, from zero

For a clean Windows 11 PC, in PowerShell. Each step says what you should see.

1. **Install Git** from <https://git-scm.com/download/win>. Open a new PowerShell window and run
   `git --version`. You should see `git version 2.` and a number.
2. **Install Node.js 24** from <https://nodejs.org> (pick a 24.x version). Run `node --version`:
   you should see `v24.`. Then run `npm --version`. If PowerShell says "running scripts is
   disabled on this system", run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer
   `Y`, and try again.
3. **Install Docker Desktop** from <https://www.docker.com/products/docker-desktop/> with the
   WSL 2 option, restart if it asks, then start Docker Desktop and wait until it says the engine
   is running. Run `docker compose version`: you should see `Docker Compose version`.
4. **Get the code:**
   `git clone https://github.com/AdderlyMH/vikunja-playwright.git`, then
   `cd vikunja-playwright`. You should see a new folder with this README in it.
5. **Install the project:** `npm ci`. It ends with `found 0 vulnerabilities`.
6. **Install the test browser:** `npx playwright install chromium`. It downloads about 330 MB and
   prints lines ending in `downloaded to ...`.
7. **Create your settings file:** `Copy-Item .env.example .env`.
8. **Fill in three secrets.** Run this command three times; each prints a new 64-character code:
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Then open
   the file with `notepad .env` and replace `replace-me-with-64-hex-chars` on these three lines,
   one code per line:
   - `VIKUNJA_SERVICE_SECRET=`
   - `VIKUNJA_DB_PASSWORD=`
   - `VIKUNJA_TESTING_TOKEN=`

   Leave `BASE_URL` and `VIKUNJA_PORT` as they are. Save and close Notepad.

9. **Start the app:** `npm run stack:up`. The first time, Docker downloads the app and its
   database. It ends with `Vikunja is ready (http://localhost:3456/api/v2/health).` You can now
   open <http://localhost:3456> in a browser and see the Vikunja login page.
10. **Run the tests:** `npm test`. It takes about a minute and ends with `90 passed`. One line is
    marked as failed (`✘`, or `x` in some terminals) instead of passed (`✓` or `ok`): that
    is the expected failure for F-033, and it counts as passed.
11. **See the report:** run `npm test -- --reporter=list,html`, then `npx playwright show-report`.
    Your browser opens the report. Press `Ctrl+C` in PowerShell to close it.

On macOS or Linux the commands are the same except step 7 (`cp .env.example .env`) and the
editor in step 8. I tested the guide on Windows only.

### Reproduce my results

With the app running (step 9). Times are from my laptop.

- **Main suite:** `npm test` → `90 passed`, with one `✘` line for F-033 (about 1 minute).
- **Visual tests:** `npm run test:visual` → `6 passed`. They run inside a pinned Linux container,
  so the first run also downloads that image.
- **Performance:** `npm run test:perf` → `13 passed` (about 1 minute). Load scripts:
  `npm run perf:k6:smoke` (30 seconds, every threshold marked as passed), `perf:k6:load` and
  `perf:k6:mix`. Run `npm run reset` after k6: it leaves test data behind.
- **Strict nightly-style run:**
  `npm test -- --retries=0 --repeat-each=3 --shuffle=20261209` → `270 passed` (about 4
  minutes). Each test runs 3 times in a shuffled order, with no second chances.
- **One finding:** `node scripts/repro/f-002.ts` → ends with `F-002: REPRODUCED`. Every finding
  has a script like it in `scripts/repro/`.
- **Stop and reset:** `npm run stack:down` stops the app and keeps its data. `npm run reset`
  wipes the data. `npm run reset:hard` deletes the database and files and starts fresh.

## How to read a result

- **Green (passed):** the test did what it checks for.
- **Red (failed):** something did not behave as expected. The report shows the step, an error
  message, a screenshot and a trace.
- **Flaky:** failed, then passed on a retry. In CI a flaky test fails the run on purpose.
- **Expected failure:** marked to fail until the app is fixed (F-033). Shown as passed while it
  fails; it would turn red if it suddenly passed.
- **Where:** online at <https://adderlymh.github.io/vikunja-playwright/> (latest `main` run), or
  locally with step 11. The visual tests have their own report:
  `npx playwright show-report playwright-report/visual`.

## Why I built it this way

- **A real app, not a demo site:** the tests run against Vikunja in a container, so they find
  what a real user would meet.
- **Versions pinned by digest:** the app, database and test images are fixed to an exact build,
  so a result can't change because something upstream changed.
- **PostgreSQL, not the default SQLite:** SQLite returned server errors under parallel tests
  (F-009, F-011), which tested the database setup instead of the app.
- **Fresh data:** each run wipes the data once, and each test creates its own users and projects,
  so tests never depend on each other.
- **Test what the app does, write down the difference:** a test that expects the documentation
  would just stay red; a finding with a repro script makes the gap visible and checkable.
- **No retries in the nightly run:** each test runs 3 times in a shuffled order, so a test that
  fails once fails the night.
- **A test-integrity check:** a skipped or expected-to-fail test needs a finding or a written
  reason, so no test can be switched off quietly.

## Known limits

- Tested in Chromium only. Other browsers, screen sizes, dark mode and other languages are not.
- F-009 and F-011 occur only with SQLite and can't be reproduced on this PostgreSQL setup.
- F-016 to F-019 and F-033 were seen with failures or timing forced by mocks: they show how the
  screen reacts, not that the real server sends that answer.
- The flaky-test fix is backed by 0 of 300 local runs and green CI runs, not by a long trend.
- Performance budgets come from my laptop's numbers until CI numbers exist. No slow-network,
  long-running or database-level tests. The k6 scripts don't run in CI.
- It is not known whether `npm run reset` removes uploaded files; `npm run reset:hard` does.

## Troubleshooting

- **`npm` says "running scripts is disabled on this system".** Cause: PowerShell's default
  policy blocks npm's launcher. Fix: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Docker commands fail to connect.** Cause: Docker Desktop is not running. Fix: start it, wait
  until the engine runs, then run `npm run stack:up` again.
- **`Invalid environment configuration` or "still holds the .env.example placeholder".** Cause:
  a secret in `.env` was not filled in. Fix: step 8.
- **`stack:up` says "ports are not available ... 127.0.0.1:3456".** Cause: another program
  uses port 3456. Fix: `Get-NetTCPConnection -LocalPort 3456 -State Listen` shows its process
  id (`OwningProcess`); stop that program. The visual tests need port 3456.
- **`stack:up` reports a crash loop after you changed `VIKUNJA_DB_PASSWORD`.** Cause: the
  database keeps the first password it was created with. Fix: `npm run reset:hard`. A second
  clone of this repo on the same PC shares that database, so it needs the same password.
- **`npm ci` prints `EBADENGINE`.** Cause: Node is older than 24. Fix: install Node 24.
- **A test fails with "browserType.launch: Executable doesn't exist".** Cause: the browser is not installed. Fix:
  step 6.

## Glossary

- **Test:** a small program that uses the app and checks one behaviour.
- **Assertion:** the check inside a test, for example "the task is shown".
- **API:** the part of the app other programs talk to, without screens.
- **UI:** the screens a person uses in the browser.
- **End to end:** testing the whole app as a user meets it, not one piece of code.
- **Playwright:** the tool that drives the browser and runs the tests.
- **TypeScript:** the programming language the tests are written in.
- **Chromium:** the open-source browser that Chrome is built on.
- **CI (continuous integration):** a server (here GitHub Actions) that runs the tests on every
  change.
- **Nightly run:** a stricter run every day, here 3 repeats, shuffled, no retries.
- **Shard:** one slice of the tests, so slices can run on separate machines at once.
- **Retry:** running a failed test again.
- **Flaky test:** a test that sometimes passes and sometimes fails with no code change.
- **Race condition:** a bug that appears only when two things happen in a certain order.
- **Mock:** a fake server answer, used to simulate errors that are hard to cause for real.
- **Visual test:** compares a screenshot with an approved one.
- **Accessibility test:** checks that people using a keyboard or a screen reader can use the
  app.
- **Screen reader:** software that reads the screen aloud for blind or low-vision users.
- **Performance budget:** the maximum time an action may take before the test fails.
- **k6:** a load-testing tool that sends many requests at once.
- **Finding:** a recorded difference between the app's documentation and its behaviour, or a
  user problem, with a severity and a repro script.
- **Severity:** how much a finding matters: high, medium, low or info.
- **Repro script:** a small script that shows a finding again and prints `REPRODUCED`.
- **Expected failure:** a test marked to fail until the app is fixed.
- **Trace:** a recording of a test run, step by step, with screenshots and network calls.
- **HTML report:** the web page Playwright writes with every test's result.
- **Docker:** runs apps in isolated boxes called containers.
- **Container / image:** an image is a packaged app; a container is a running copy of it.
- **Digest:** a fingerprint of an image, so the exact same build is used every time.
- **Docker Desktop / WSL 2:** Docker for Windows; WSL 2 is the Linux layer it runs on.
- **Stack:** the app plus its database, started together.
- **PostgreSQL / SQLite:** two databases; Vikunja can use either.
- **Node.js / npm:** the program that runs the test code, and its package installer.
- **PowerShell:** the Windows command line.
- **Git / clone:** the version-control tool, and copying a repository to your PC.
- **`.env` file / secret:** a local settings file holding random passwords; never shared.
- **Kanban board:** tasks shown as cards in columns (buckets), for example "Done".
- **Load test / threshold:** a load test sends many requests at once; a threshold is the limit
  that makes it fail.
- **Port:** the number an app listens on; Vikunja uses 3456 here.
- **Repository / commit / `main`:** the project's folder under version control, one saved change
  in it, and its main line of changes.
- **Test-integrity check:** a script that blocks a test from being skipped without a written
  reason.
- **Seed (shuffle):** a number that fixes the shuffled order, so a run can be repeated.
- **GitHub Pages:** GitHub's web hosting, used here for the latest report.

## About me

Adderly Mejía:
[LinkedIn](https://www.linkedin.com/in/adderly-mej%C3%ADa-229403139) ·
[GitHub](https://github.com/AdderlyMH)

## Licence

MIT, see [LICENSE](LICENSE). Vikunja itself is a separate project with its own licence; this
repository only runs its published container image.

## Where to go deeper

- [docs/technical-guide.md](docs/technical-guide.md): scripts, CI jobs, the nightly run, project
  layout.
- [docs/findings.md](docs/findings.md): all 33 findings with impact and repro steps.
- [docs/flaky-test-case-study.md](docs/flaky-test-case-study.md): the flaky test, from symptom to
  fix.
- [CLAUDE.md](CLAUDE.md): the full engineering rules and the reasons behind them.
