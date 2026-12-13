# vikunja-playwright

Playwright + TypeScript end-to-end suite for [Vikunja](https://vikunja.io), run against a pinned local
container. Developed on Windows 11 (WebStorm, Docker Desktop). CI runs on Linux. The API suite lives in
`tests/api/` (Playwright project `api`, no browser). The UI suite lives in `tests/ui/` plus the
planner seed `tests/seed.spec.ts` (page objects in `src/ui/`, projects `chromium` and `mocked`); UI
plans live in `specs/`. CI runs both suites.
Spec-vs-reality differences are recorded in `docs/findings.md`.

## Commands

| Command               | What it does                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`              | Install. `prepare` sets `core.hooksPath=.githooks`.                                                                                     |
| `npm run stack:up`    | `docker compose up -d`, then wait for Vikunja (fails fast if the container crash-loops).                                                |
| `npm run stack:down`  | Stop the stack (data kept).                                                                                                             |
| `npm run reset`       | Wipe all data via `DELETE /api/v2/test/all`.                                                                                            |
| `npm run reset:hard`  | `docker compose down -v`, then `stack:up`. Also wipes the database and uploaded files.                                                  |
| `npm run spec:fetch`  | Save the container's own spec to `openapi/vikunja-<version>.json`.                                                                      |
| `npm run spec:types`  | Generate `src/api/generated/schema.d.ts` from the pinned spec (openapi-typescript).                                                     |
| `npm run lint`        | ESLint, zero warnings allowed.                                                                                                          |
| `npm run typecheck`   | `tsc` (strict, no emit), then `tsc -p perf/k6` (the k6 scripts, k6 types only).                                                         |
| `npm run format`      | Prettier write.                                                                                                                         |
| `npm test`            | `playwright test` on projects `api`, `chromium`, `mocked` (never `visual`). Needs the stack up (global setup). Writes no auth files.    |
| `npm run test:perf`   | `playwright test --project=perf`: API and browser budgets, serial, real backend (see "Performance tests"). Not part of `npm test`.      |
| `npm run perf:k6:*`   | `smoke`, `load`, `mix`: k6 in the pinned image against the local stack (`scripts/k6-docker.mjs`). Local only; `npm run reset` after.    |
| `npm run test:visual` | The visual tests in the pinned Playwright image (`scripts/visual-docker.mjs`, see "Visual tests"). Extra args after `--` are forwarded. |
| `test:visual:update`  | `npm run test:visual:update`: regenerate the baselines in the container. The user's call: the integrity hook blocks it for Claude.      |
| `npm run test:api`    | `playwright test --project=api`: the API suite only.                                                                                    |
| `npm run test:real`   | `playwright test --project=api --project=chromium`: everything against the real backend, no mocks.                                      |
| `npm run test:mocked` | `playwright test --project=mocked`: the mocked UI tests only (`tests/ui/mocked/`, see "Mocked tests").                                  |
| `npm run check:tests` | Scan `tests/` for `.only(` and for `test.skip/fixme/fail(` without a marker (see Hooks).                                                |

First run: copy `.env.example` to `.env` and fill all three secrets (`VIKUNJA_SERVICE_SECRET`,
`VIKUNJA_TESTING_TOKEN`, `VIKUNJA_DB_PASSWORD`) with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

## Stack

- Image: `vikunja/vikunja:2.8.0`, pinned by digest in `docker-compose.yml`. When you upgrade, change the
  tag **and** the digest together, then run `npm run spec:fetch` and review the API diff.
- The port is bound to `127.0.0.1` only, because the testing token enables DB-wipe routes. Never expose
  it beyond loopback.
- Database: PostgreSQL (`postgres:18.7-alpine`, pinned by digest, service `db`). It is not SQLite,
  because SQLite's single writer makes Vikunja return 500 "database is locked" under parallel tests
  (`docs/findings.md` F-009, F-011). The db port is **not** published: only `vikunja` reaches it, as
  host `db`. `vikunja` starts after the `pg_isready` healthcheck passes (`depends_on: service_healthy`).
  The password comes from `VIKUNJA_DB_PASSWORD` in `.env`. Postgres applies it only when the volume is
  first created, so after changing it run `docker compose down -v`, then `npm run stack:up`.
- Data lives in named volumes (`vikunja-pg`, `vikunja-files`). Never bind-mount host paths. The Vikunja
  container runs as root (`user: '0:0'`), because the image's uid 1000 can't write to the fresh
  root-owned `vikunja-files` volume. This override is for the throwaway test container only.
- `stack:up` watches both containers (`vikunja-e2e-vikunja-1`, `vikunja-e2e-db-1`) and fails fast on a
  crash loop or an `unhealthy` healthcheck, printing the last 30 log lines.
- `VIKUNJA_RATELIMIT_NOAUTHLIMIT` is raised to 1000, because the unauthenticated limit (10 per 60 s per
  IP) applies even with `RATELIMIT_ENABLED=false` (Known unknowns #6).
- `POST /user/token/refresh` has its **own** limit, 60 per window per IP (`X-Ratelimit-Limit: 60`,
  2026-12-07; config key `ratelimit.tokenrefreshlimit`, env `VIKUNJA_RATELIMIT_TOKENREFRESHLIMIT`;
  it applies with `RATELIMIT_ENABLED=false` too, and 401 answers count, checked 2026-12-08).
  `docker-compose.yml` raises it to 1000: every UI context logs in fresh and refreshes for real on
  each page load, so a parallel UI run needs more than 60 per minute, and `fresh-login.spec.ts`
  needs a real refresh to succeed. The mocked session tests still mock the refresh (forced answers).
- `VIKUNJA_SERVICE_SECRET` is fixed in `.env` so JWTs survive restarts. Changing `.env` requires
  `docker compose up -d --force-recreate`.

## Data reset rules

- Call `resetData()` (`src/support/vikunja-admin.ts`) **only in global setup**
  (`src/setup/global-setup.ts`). Never call it per test or in fixtures. Parallel workers share one
  Vikunja instance, so a reset wipes other workers' data mid-run.
- Tests isolate themselves by creating their own uniquely named users and projects through the API.
- The reset route compares the raw `Authorization` header with the token. It sends no `Bearer` prefix.
- Never edit the DB by hand. Use `reset:hard` when uploaded files must go too.

## API

- Seed and arrange through **v2** (`/api/v2`, OpenAPI 3.1, REST: `POST` creates, `PUT` replaces, `PATCH`
  partially updates).
  Exception: `PUT /projects/{id}` keeps omitted fields (`docs/findings.md` F-004). Task PUT does replace.
- Auth schemes: `JWTKeyAuth` (bearer JWT from `POST /api/v2/login`) or `APITokenAuth` (bearer API
  token with a `tk_` prefix, from `POST /api/v2/tokens`). The spec's scheme descriptions still say
  `/api/v1/login` and `/api/v1/tokens`. They are out of date, because v2 has both paths.
- Reset routes (v2, used by `resetData()`): `DELETE /api/v2/test/all` and
  `PUT /api/v2/test/{table}?truncate=true|false`. Both take the raw testing token in `Authorization`.
  v2 replaces a table with `PUT`, where v1 uses `PATCH`.
- Task labels: `GET`/`POST /tasks/{task}/labels`, `PUT /tasks/{task}/labels/bulk` (replace all),
  `DELETE /tasks/{task}/labels/{label}`.
- Project shares: `POST /projects/{project}/users` `{ username, permission }` (0 read only, the
  default; 1 read & write; 2 admin) → 201 `ProjectUser`. Observed: 409 code 7002 if the user already
  has access, 404 code 1005 for an unknown user, 403 for a caller who is not a project admin.
- Task dates: an unset `due_date` (like every task date) is `0001-01-01T00:00:00Z`, never null;
  sending `due_date: null` clears it to that (`docs/findings.md` F-008).
- v1 is used only by the `waitForVikunja()` fallback to `/api/v1/info`. v1 uses PUT for create and
  POST for update. Do not copy that.
- Source of truth: `openapi/vikunja-2.8.0.json` (from `spec:fetch`), **not** try.vikunja.io, which runs
  unreleased `main`.
- When you upgrade the spec, run `npm run spec:types` too, then `npm run typecheck`. The generated file is
  committed and excluded from ESLint and Prettier. It is generated with `--default-non-nullable=false`,
  because otherwise fields with a spec `default` become required, e.g. `VikunjaErrorModel.type`, which
  real error bodies leave out.

## API test layer (`src/api/`, `tests/api/`)

- Client: `createApiClient(context)` (`src/api/index.ts`) → `auth`, `projects`, `projectUsers`
  (`share(projectId, { username, permission? })`, `SHARE_PERMISSION` in `contracts.ts`), `tasks`,
  `labels`, `taskLabels`. Request types come from the generated schema (`src/api/types.ts`). Each call returns an
  `ApiResponse`: `data()` checks the expected success status and parses with Zod, `problem()` parses
  problem+json errors, and `legacyError()` parses the v1-style 401 body.
- Contracts: `src/api/contracts.ts` is small and hand-written. Each schema has
  `satisfies z.ZodType<Schema<'X'>>`, so it must stay assignable to the generated type. List only fields
  that every real response carries. Do not mirror the spec. One documented exception: `GET /projects`
  entries use `ProjectListEntrySchema` (any non-zero id), because the list returns saved filters as
  pseudo-projects with negative ids (`docs/findings.md` F-032); every other project response keeps
  `ProjectSchema` (`id > 0`).
- Paths: `baseURL` is `env.apiV2BaseUrl` (with a trailing slash), and the client strips the leading `/`
  from spec paths. Without that, Playwright drops `/api/v2`.
- Fixtures: import `test`, `expect` and `finding` only from `src/fixtures/index.ts`. Worker-scoped
  `userA`/`userB` (random passwords). Test-scoped `api` (A), `apiB` (B), `anonApi`, `clientFor(token)` and
  `register(body)`. Every API fixture, `anonApi` and so `register` included, builds its own request
  context on `env.apiV2BaseUrl`, never the built-in `request` (whose baseURL is the UI origin in
  browser projects), so they work in both the `api` and `chromium` projects.
- Concurrency: on the PostgreSQL stack, concurrent registrations and concurrent task creates in one
  project succeed. Do not switch the stack back to SQLite: there they return 500 "database is locked"
  (findings F-009, F-011).
- Data: builders in `src/data/builders.ts` (unique names). Each test creates what it needs. Compare a
  create response with later reads through stable fields (`tests/api/support/compare.ts`, F-013).
- Spec vs reality: assert the real behaviour, add an entry to `docs/findings.md`, and annotate the test
  with `{ annotation: finding('F-0xx') }`. Tag every `describe` with `@api`.

## UI test layer (`src/ui/`, `tests/setup/`, `tests/seed.spec.ts`)

- How the 2.8.0 frontend authenticates (inspected 2026-12-03 against the running container):
  - `localStorage.token` holds a JWT that **always lives 600 s**. `long_token` does not change that.
  - `vikunja_refresh_token` is an httpOnly, `SameSite=Lax` cookie, set twice (paths
    `/api/v1/user/token/refresh` and `/api/v2/user/token/refresh`). It lives 3 days, or **30 days
    with `long_token: true`** (the "Stay logged in" checkbox). An API login sets it too.
  - The frontend calls `POST /api/v2/user/token/refresh` on load and periodically. The refresh token
    **rotates and is single-use**: reusing one returns 401 `code 16002`. Old JWTs stay valid until
    they expire. While the JWT in localStorage is still valid, a failed refresh does not log the
    user out. With an expired JWT the app calls the refresh first: if it succeeds, the user stays
    logged in; if it fails (e.g. a reused cookie), the app goes to `/login` (checked 2026-12-07 with
    a forced-expired JWT and a valid or a stale refresh cookie).
  - Other localStorage keys (`API_URL`, `serverClockOffset`, menu state) are UI preferences.
- Logins (since 2026-12-09; no `setup` project, nothing on disk): each worker registers its own UI
  owner and member through the API on first use (`uiAccounts` in `src/fixtures/index.ts`; random
  passwords from `buildUserCredentials()`, kept in memory only), after global setup's reset. **Every
  browser context logged in as one of them gets its own fresh API login** (`long_token: true`, a
  new JWT and its own refresh cookie, put in with `buildStorageState`), so no single-use refresh
  cookie is ever shared (Known unknowns #12, closed). Projects `chromium` and `mocked` set
  `uiAuth: 'owner'` (a fixture option): the built-in context, so `page`, of every test gets a fresh
  owner login, unless the test sets `storageState` with `test.use` (logged out). Other projects
  keep `uiAuth: 'none'` and never register UI users. Cost: one login (p50 about 110 ms) per context.
  Browser projects pin `locale: 'en-US'` and `timezoneId: 'UTC'`: the date picker names days in the
  locale and stores a picked day as noon local time.
- **For the Phase 8 decision records:** UI passwords are no longer written to disk (`.auth/users.json`
  is gone with the `setup` project); they live in the worker's memory for its lifetime. `.auth/`
  stays in `.gitignore` and in every CI upload exclusion as a backstop.
- Fixtures (UI): `ownerApi`/`memberApi` (test-scoped, a fresh API login per test: an API JWT also
  lives only `service.jwtttlshort`, 600 s, and a worker-scoped client failed with 401 once its worker
  outlived it, seen with a 30 s JWT), `uiUsers` (this worker's owner and member), `memberPage` (a
  page in its own context with a fresh member login), and `freshStorageState(role, { jwt? })` (a
  fresh login as a storage state, for a context the test opens with `extraContext`; `jwt:
'expired'` puts `expiredJwt` next to the valid refresh cookie). A login test starts logged out with
  `test.use({ storageState: { cookies: [], origins: [] } })` and registers its own user through
  `register` (it targets the API base URL, so it works in `chromium`; checked 2026-12-06). Seed
  through `ownerApi`, never through the UI unless the UI is what is tested; share a project with
  `ownerApi.projectUsers.share`. For the mocked tests (see "Mocked tests"): `mocks` (route helpers
  for `page`, cleaned up in teardown), `extraContext`, `isolatedSession`, and the `expectSteady`
  helper.
- Page objects (`src/ui/`, import from `src/ui/index.ts`): composition, no inheritance, no
  assertions in actions. Exception: an action may use `expect` as a readiness gate on its own
  input or on the app having applied its save (`TaskDetail.setDescription` waits for an editable,
  focused editor and checks the text before Save; `rename` and `ProjectTasksPage.filter` check the
  typed text of their contenteditables; the "applied" gates in "Save waits" below); it never
  asserts the outcome. `LoginPage` (only for the login tests), `ProjectTasksPage` (List view,
  filters, view links; it composes `TaskDetail` and `KanbanBoard`), `TaskDetail`, `KanbanBoard`,
  `ShareDialog` (the project's "Share this project" dialog), `Notifications` (toast messages, no
  actions), `AppShell` (offline screen, page-load counter, loading semantics), `RegisterPage`
  (only for the axe scan), `Keyboard` (every key press of the keyboard tests, `tabTo()`, the
  focused element). Every action was checked against the live UI (2026-12-03; `ShareDialog`
  2026-12-04; `Keyboard` 2026-12-07), with results confirmed through the API.
- UI behaviour to know (checked 2026-12-04):
  - Done tasks: ticking a task in the List view saves `done = true` at once, but the row stays
    visible with its checkbox checked (still there after 12 s). It is hidden (view filter
    `done = false`) only after a reload or after switching to another view and back. The Table view
    shows done tasks, with "Done" in the Done column. In the Kanban view a done task sits in the
    "Done" bucket with a "Done" badge.
  - The List view's `done = false` view filter is combined with a typed filter, so `done = true`
    there shows nothing; use the Table view to filter on done.
  - The share dialog's user search reacts to key events only, so use `pressSequentially`, not
    `fill`. The result is an `option` in a `listbox`. A new share is "Read only": the member sees the
    project in the sidebar and on `/projects`, sees its tasks, but gets a disabled done checkbox, a
    plain (non-editable) title and no edit buttons, and the API answers 403 to their PATCH.
  - Kanban moves send `PUT .../buckets/{id}/tasks`.
  - The description editor must be editable (and, after "Edit", focused) before typing; `fill`
    raced it on a loaded runner and appended to the old text (CI run, 2026-12-07). A saved
    one-line description is stored as `<p>text</p>`.
  - Every task-view save sends the whole task (`application/json-patch+json`) from the app's
    in-memory copy, which is updated only after the previous response has been processed. A save
    sent in that window undoes the earlier edit (`docs/findings.md` F-015, 2026-12-07). Signals that
    the app has applied a save: `document.title` = `<title> | Vikunja` (rename), "Saved!" added in
    the Description section (description), the toast "The task was saved successfully." added
    (priority, due date). The toast lasts about 4 s, and a second save while it is shown adds no
    new one.
  - After a UI login the app lands on `/`, with the user menu button named after the username and a
    greeting h1 that contains the username.
- Tag UI `describe`s with `@ui`.

### Save waits (`src/ui/api-wait.ts`)

Actions that save resolve only after `untilSaved()` sees a 2xx for the request below (method and
pathname only; a non-2xx throws). A 2xx does not mean the app has applied the save (F-015), so
task-detail actions also wait for an "applied" signal where one exists: `untilShown()` arms a
MutationObserver in a scope before the action and waits until a node with the text is added
(short-lived indicators count; it throws at once if the text is already shown). Assert on the
result for the actions without a wait.

`TaskDetail.rename`, `ProjectTasksPage.addTask` and `toggleDone` take an optional
`{ expect: { status } | 'aborted' }` for mocked failure tests: the action then uses
`untilAnswered()`, resolves only on exactly that answer (it throws on any other, including a real
2xx when the mock did not match) and skips the "applied" gate; readiness gates still run.
`untilSaved()` is built on the same wait and also throws at once when its request fails at the
network level.

| Action                                        | Request                                   | 2xx waited?              | Applied gate                                    |
| --------------------------------------------- | ----------------------------------------- | ------------------------ | ----------------------------------------------- |
| `ProjectTasksPage.goto` (navigation, no save) | first `GET .../views/{view}/tasks`        | yes (`VIEW_TASKS`)       | empty state or a done checkbox shown (F-033)    |
| `ProjectTasksPage.addTask`                    | `POST /api/v2/projects/{id}/tasks/bulk`   | yes (`TASK_BULK_CREATE`) | none                                            |
| `ProjectTasksPage.submitNewTask` (empty)      | none (an empty submit sends nothing)      | no                       | none                                            |
| `ProjectTasksPage.toggleDone`                 | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | none                                            |
| `ProjectTasksPage.filter`                     | `GET` of the view's tasks (saves nothing) | no, assert on the result | none (checks the typed query before submitting) |
| `TaskDetail.complete`                         | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | none                                            |
| `TaskDetail.rename`                           | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | `document.title` = `<title> \| Vikunja`         |
| `TaskDetail.setDescription`                   | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | "Saved!" added in the Description section       |
| `TaskDetail.choosePriority`                   | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | success toast added                             |
| `TaskDetail.chooseDueDate`                    | `PATCH /api/v2/tasks/{id}`                | yes (`TASK_PATCH`)       | none: after a priority save no new toast shows  |
| `KanbanBoard.moveCard`                        | `PUT .../buckets/{id}/tasks`              | yes (`BUCKET_TASKS_PUT`) | none                                            |
| `ShareDialog.shareWithUser`, `setPermission`  | the share request (not matched)           | no, assert on the row    | none                                            |
| `LoginPage.login`                             | the login request (not matched)           | no, assert on the result | none                                            |

A test with a save after `chooseDueDate`, `complete`, `toggleDone` or `moveCard` must not rely on
the first edit surviving: check every field through `ownerApi` after a reload, in one assertion.

`ProjectTasksPage.goto` resolves only once the List's first task list is rendered: a task added
before that answer arrives is never shown (F-033; `create-task.spec.ts` failed 5 of 300 runs that
way, 0 of 300 after the wait, 2026-12-09). A non-2xx or failed answer returns at once (failure tests
assert the failure UI). Pass `{ waitForList: false }` only when the test holds that request on
purpose or the page never reaches the List (a redirect to `/login`).

## Selectors

- Use `getByRole` and `getByLabel` first, then stable ids (`#username`, `#password`, `#loginform`),
  then visible text.
- `testIdAttribute` is deliberately unset. Do not depend on `data-cy` or `data-testid` (see Known
  unknowns #4).

### Fallback locators

Only places in `src/ui/` that are not plain role or label locators, and why (from ARIA snapshots of
the 2.8.0 UI, 2026-12-03):

| Element                         | Locator                                                                                                                                           | Why                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Login "Stay logged in" (click)  | `getByText('Stay logged in', { exact: true })` (the label)                                                                                        | `check()` on the checkbox reports "did not change its state"; clicking the label works. State is still read from `getByRole('checkbox')`.       |
| List "Mark '…' as done" (click) | `getByRole('checkbox', { name }).locator('xpath=..')`                                                                                             | The input is `is-sr-only` (0.125 px, clipped), so Playwright sees it as outside the viewport. Its parent `<label>` has only an SVG, no text.    |
| List task row                   | none: task link and checkbox by name                                                                                                              | Rows are `div`s inside `ul.tasks`, with no `listitem` role. Do not build a row locator.                                                         |
| Kanban card                     | `listitem` with an h3, `hasNot` an h2                                                                                                             | Bucket `listitem`s contain card headings too; excluding items with an h2 (the bucket name) keeps only cards.                                    |
| Table data row                  | `row` `hasNot` a `columnheader`; one task: `has` its title `link` (exact)                                                                         | The header row is a `row` too. The `#` cell's link is named `#<index>`, so the exact title only matches the Title cell (2026-12-06).            |
| Login password                  | `getByLabel('Password', { exact: true })`                                                                                                         | The "Show the password" toggle also matches a non-exact label.                                                                                  |
| Task description                | `getByLabel(/^Enter a description/)`                                                                                                              | The tiptap editor is a contenteditable `div` with an `aria-label` but no `textbox` role.                                                        |
| Description section (gate)      | `getByRole('heading', { name: 'Description', level: 2 }).locator('xpath=..')`                                                                     | Scope for the "Saved!" gate. Not exact: while "Saved!" shows, the heading's name is "Description Saved!" (2026-12-07).                          |
| Success toast scope (gate)      | `page.locator('body')`                                                                                                                            | The toast renders outside `main`, as a `div` with no role (2026-12-07). Used only as the scope that `untilShown()` watches.                     |
| List empty state                | `getByText('This project is currently empty.')` in `main` (not exact)                                                                             | A plain paragraph with no role that also holds the "Create a task." button, so the text is matched as a substring (2026-12-07).                 |
| Toast message (`Notifications`) | `getByRole('status').filter({ hasText })`                                                                                                         | Toasts sit in a global `role="status"` region outside `main`; the task view also has an empty sr-only status, so filter by text (2026-12-07).   |
| Due date day                    | `getByRole('button', { name: 'February 15, 2027' })` in dialog                                                                                    | Day buttons are named by their en-US long date, so the locale is pinned to `en-US`. The Year textbox needs Enter before the grid updates.       |
| Share dialog "no users" text    | `getByText('Not shared with any users yet.', { exact: true })` in the dialog                                                                      | A plain paragraph with no role. The teams section has a twin "… any teams yet.", so the match is exact (2026-12-06).                            |
| Share dialog "Share" (users)    | `div` that `has` the "Shared with these users" heading and `hasNot` the teams heading, then `getByRole('button', { name: 'Share', exact: true })` | The user and team sections each have a "Share" button with identical markup and no landmark; this scoping matches exactly one section.          |
| Share dialog "Share" (teams)    | the mirror of the users section: `has` the teams heading, `hasNot` the users heading                                                              | Same reason; used for the keyboard Tab order (2026-12-07).                                                                                      |
| Login form (ARIA snapshot)      | `#loginform` in `main`                                                                                                                            | The form has no role or name of its own (a `form` without a name is not a landmark); its stable id is the only handle (2026-12-07).             |
| Task header (ARIA snapshot)     | `getByRole('heading', { name: 'Title', level: 1 }).locator('xpath=..')` (`div.heading`)                                                           | The "#<index>" button and the h1 share a parent with no role or landmark (2026-12-07).                                                          |
| List loading state              | `main.locator('.loader-container.is-loading')`                                                                                                    | The loading state is CSS only: no `aria-busy`, no progressbar/status role, no text (F-030, 2026-12-07).                                         |
| Busy regions (`AppShell`)       | `page.locator('[aria-busy="true"]')`                                                                                                              | `aria-busy` is a state, not a role, so no role query finds it. Used to assert that nothing is marked busy (F-030).                              |
| Share dialog card (screenshot)  | `share.root.getByRole('banner').locator('xpath=..')` (`div.card`)                                                                                 | The `<dialog>` covers the whole viewport (page behind included); its 640 × 582 content card has no role, only the dialog's banner (2026-12-07). |
| Focused element (`Keyboard`)    | `page.locator(':focus')`, `scope.locator(':focus')`                                                                                               | Playwright has no role query for focus. Matches nothing while focus is on the document or has left the page (2026-12-07).                       |

## Mocked tests (`tests/ui/mocked/`, `src/ui/mocks.ts`)

- Project `mocked` (`ui/mocked/**/*.spec.ts`, `uiAuth: 'owner'`, a fresh owner login per test); `chromium`
  ignores that folder. Tag the `describe` `{ tag: ['@ui', '@mocked'] }`. The frontend and the seed
  data are real (seed through `ownerApi`); only API responses are altered with `page.route`.
- Service workers are blocked in every browser project (`serviceWorkers: 'block'` in
  `browserUse`): with the app's worker in control, a task PATCH bypassed `page.route` in 5 of 67
  probe runs (0 of 40 blocked), and `untilSaved()` could miss such a request. The app then logs
  "Error during service worker registration: TypeError …" on every load; ignore it in any console
  assertion.
- Tests import from `src/fixtures/index.ts`, `src/ui` and `src/data` (builders, `uniqueName`) only.
- Helpers come from the `mocks` fixture: `failWith(route, response)`, `answerWith(route,
response)` (forced successes), `abortWith(route, code)`, `hold(route)` (`arrived()`,
  `release()`, `abort()`, instead of sleeps; it holds the request before it reaches the server,
  so the released request gets a fresh answer), `holdResponse(route)` (same interface; the request
  reaches the server at once and its real answer is held until `release()`, so it can be delivered
  stale, after a newer change: the F-033 repro), `delay(route, ms)` (only for the perf sanity test: the timer lives in the route handler),
  `emptyList()`, `goOffline()` (returns the go-online function), `sequence()` (every handled
  request in order, by route name, to pin an order when a total is timing-dependent). Routes:
  `API_ROUTES` (`taskPatch`, `taskBulkCreate`, `viewTasks`, `tokenRefresh`). Bodies:
  `SERVER_ERROR` (F-009), `FORBIDDEN` (captured 403), `LEGACY_401` (F-001), `REFRESH_REJECTED`
  (401 code 16002, a spent refresh cookie), `tokenResponse(jwt)` (refresh 200), `problem(status,
detail, code?)`. Toasts: `Notifications.message(text)`, `Notifications.errors`. Offline screen
  and reload counter: `AppShell`.
- `expectSteady(probe, expected)` (fixtures) polls until a value has stayed the same for 5 polls
  200 ms apart: use it for "nothing was stored / no retry / no toast" after a forced failure, never
  a single instant check. Retry counts settle about 1 s after the failure.
- The app refreshes the token once or twice on load (timing-dependent), so never pin a total refresh
  count; pin the refreshes after each 401 (`sequence()`) and allow 1 or 2 for the load.
- Other contexts: `extraContext(storageState?)` (project settings, a fresh owner login by default,
  closed in teardown). `isolatedSession({ jwt })`: a fresh user in its own context with its own refresh
  cookie and its own `mocks`; `jwt: 'expired'` puts `expiredJwt(userId)` (`src/ui/auth-state.ts`:
  an unsigned token with a past `exp`, which the frontend only decodes) into localStorage. Session
  tests use it so their mocked refresh answers concern a user of their own.
- Always assert `mock.calls()`, and pass `{ expect }` to the page-object action, so a mock that
  never matched fails the test. `remove()` unroutes exactly that mock; the fixture's teardown
  removes every route, aborts held requests and goes back online, so nothing is left routed.
- Mocked failures are forced conditions: they show how the UI handles an answer, not that the server
  sends it (a natural 500 could not be produced on the Postgres stack). Say so in findings.
- HAR files (`src/ui/har.ts`): `harFile(name)` gives a path in `.cache/har/` (gitignored, not
  uploaded by CI); `recordApiHar(page, path)` records API v2 only and the file is written when the
  context closes; `replayApiHar(page, path)` serves API v2 from it, aborts anything not in it
  (`aborted()` lists those) and stubs the `/api/v2/ws` websocket. Record and replay inside the test
  in `extraContext()` contexts, change the backend in between (so the test proves the replay is not
  the live API), and delete the file in a `finally`. Never commit or upload a HAR: it holds bearer
  JWTs, the refresh-token cookie and a `Set-Cookie` with a new refresh token (pre-commit's JWT
  pattern would flag it). Never record into `test-results/` (`testInfo.outputPath()`), which CI
  uploads.

## Accessibility tests (`src/a11y/`, `tests/ui/a11y/`)

- Run them with `npx playwright test tests/ui/a11y --project=chromium` (project `chromium`, real
  backend, tag `{ tag: ['@ui', '@a11y'] }`). Scanner: `@axe-core/playwright` **4.14.1** (axe-core
  4.14.1, MPL-2.0), pinned exactly; tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`,
  `best-practice` (`AXE_TAGS`).
- Helper (`src/a11y/index.ts`, not `src/ui`, because it asserts): `scan(page, { scope? })` waits until
  no finite CSS animation or transition runs (the task view fades its Priority and Due Date columns
  in; infinite ones such as the spinner are ignored), runs axe on the page or on one element, and
  returns plain data (rule id, impact, WCAG tags, node count, first target per node, help URL,
  failure summaries, and the "needs review" counts). `expectViolations(scan, known)`, with `known`
  = rule id → `{ finding: 'F-0xx' | ['F-0xx', …], nodes }`, adds a `finding()` annotation per finding,
  attaches the scan as JSON (`axe <path>`), and fails unless the violations match `known` exactly.
  A list of findings is for a rule that hits two components in one scan (task view contrast: F-020
  and F-021). "Needs review" results are attached, never asserted.
- Reading a failure: the message lists one line per difference. `new:` a violation not in `known`
  (with an example target and the rule's help URL; the attachment has every node's HTML and axe's
  summary); `worse:` more nodes than recorded; `partly fixed:` fewer nodes; `fixed:` a recorded
  violation is gone. Node counts must match exactly, in both directions.
- Adding a known violation: confirm it in 3 of 3 runs, write the finding (rule, WCAG criterion, axe
  impact, where, nodes, user impact, severity, a `scripts/repro/f-0xx.ts` that prints REPRODUCED;
  `scripts/repro/lib-browser.ts` has `runAxeRepro()`), then add it to `known` in every state that shows
  it. Removing one (the app fixed it): the test fails with `fixed:`; delete the entry from `known`
  and close the finding in `docs/findings.md`.
- Exclusions: none. No rule is disabled and no element excluded; the probe found no axe false
  positive. Only a proven false positive may be excluded, with the narrowest selector, the reason in
  a comment in `src/a11y/index.ts` **and** here. Never `disableRules`.
- Scans of logged-in states run as a fresh user (`isolatedSession`): the worker's owner collects every
  project of that worker's tests, and the sidebar is part of each whole-page scan. Seeds are fixed, because layout
  changes the result: with a 4th task the List page scrolls, and axe reports the sidebar contrast
  (F-021) as "needs review" instead of a violation (the Table and Kanban views always scroll).
- Scanned states (all identical in 3 of 3 probe runs on rule ids, impacts and node counts,
  2026-12-07): login, register, List with 3 tasks, Table, Kanban, task detail (description, priority,
  due date), share dialog, Filters dialog, empty project, offline screen, List while its task request
  is held (spinner shown; the one mock, `mocks.hold`). **No state was unstable.** Node targets
  differed between runs only by project ids in sidebar links and, before the animation wait, by a
  Vue transition class in the task view.
- ARIA snapshots (`aria-snapshots.spec.ts`): small regions only (login form, List empty state, task
  header plus the Priority combobox and the done button, share dialog), regex for titles and indexes.
- Keyboard (`keyboard.spec.ts`): "Add a task…" is autofocused on load; Enter creates the task and
  keeps focus in the text box; Tab order to the new task is magic-prefix help → done checkbox → link.
  The share dialog is a native modal `<dialog>`: focus moves to "Close dialog", Tab cycles its 7
  controls and, after "Cancel", leaves the page (Chrome's browser UI; `Keyboard.focused` matches
  nothing) instead of reaching the page behind. Focus after a view change is F-031.
- Loading (`loading-state.spec.ts`): the List's loading state is not exposed (F-030).

## Visual tests (`tests/visual/`, `src/ui/visual.ts`, `scripts/visual-docker.mjs`)

- **Why Docker:** screenshots depend on the OS, fonts and Chromium build, so baselines rendered on
  Windows would never match Linux CI. Every screenshot (baseline or comparison) is rendered in the
  official image `mcr.microsoft.com/playwright:v1.65.2-noble`, pinned by its index digest
  `sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5` and run as
  `--platform linux/amd64` (an arm64 host would get another Chromium build). The tag must equal the
  exact `@playwright/test` version; the script fails otherwise. On a Playwright upgrade change
  `IMAGE_TAG` and `IMAGE_DIGEST` in the script together, then regenerate the baselines.
- **Never commit baselines generated on the host.** Only container output is ever committed. On the
  host the `visual` project fails every test at once (`visualTest`'s auto fixture checks
  `VISUAL_IN_DOCKER`, which only the script sets) before any page opens, so nothing is written.
  `npm test` leaves the project out; a bare `npx playwright test` includes it and fails with that
  message.
- **The script** (`npm run test:visual`, extra args after `--`, e.g. `-- --repeat-each=10`): finds the
  running vikunja container with `docker compose ps`, then `docker run --rm --init --ipc=host` with
  the repo mounted at `/work`, a named volume `vikunja-e2e-visual-node-modules` over
  `/work/node_modules` (the host's Windows modules are never used; `npm ci --ignore-scripts` runs
  in the container only when the lockfile or the image changed, about 5-10 s), and
  `--network container:<vikunja>`. Env is passed by name (`--env VIKUNJA_TESTING_TOKEN`), so no
  value appears in the command line or logs. The exit code is Playwright's. Global setup resets the
  data, as in every run: do not run it while other tests run.
- **Networking:** the frontend calls its public URL `http://localhost:3456` (`API_URL` baked into
  `index.html` from `VIKUNJA_SERVICE_PUBLICURL`). Sharing vikunja's network namespace makes
  `localhost:3456` inside the container Vikunja itself, on Docker Desktop and on Linux runners alike.
  `host.docker.internal` would load the page but every API call would go to the container's own
  localhost (and it does not exist on Linux by default). So `VIKUNJA_PORT` must be 3456; the script
  fails otherwise.
- **Updating baselines** (the user's call; the integrity hook blocks it for Claude):
  `npm run test:visual:update`, then review the PNGs in `tests/visual/__screenshots__/` and commit
  them. Snapshot path: `tests/visual/__screenshots__/<spec file>/<name>.png`, no platform suffix.
- **Settings** (project `visual`): Desktop Chrome 1280 × 720, `en-US`, UTC, service workers blocked,
  no storage state (fresh user per test via `isolatedSession`, or logged out), `animations:
'disabled'`, `caret: 'hide'`, `scale: 'css'`. Chromium runs with `--num-raster-threads=1
--disable-partial-raster`: without them rounded corners differed by one colour unit in 1-4 pixels
  in 22 of 60 shots under 4 workers; with them 0 of 180. Before each shot, `untilAnimationsSettled()`
  waits for finite CSS transitions (an autofocused input starts 6; without the wait 2 of 20 loads
  differed). `freezeClock()` fixes `Date` at `VISUAL_NOW` (2026-12-01T12:00Z) so relative due dates
  ("Due in 2 months") never drift; it lies in the past, so the JWT always looks unexpired.
- **Tolerance: zero** (`maxDiffPixels: 0`, `threshold: 0`). Never raise it to hide a change.
- **Masks** (all in `VisualMasks`, `src/ui/visual.ts`; the reason is next to each): the whole app
  header (the random username, and the centred title and icons shift with its rendered width, even
  with a digits-only name or only the user menu masked); the comment box avatar (username initial and
  colour); "Created … by <username>" in the task view. Titles, task indexes (#1-#3 in a fresh
  project) and dates under the frozen clock are not masked, so seeds are fixed, not unique.
- **Screenshots (6):** login page, empty project, List with 3 tasks (one due), Kanban (full pages),
  task detail (the 1280 × 720 viewport), share dialog (its content card only).
- **Reading a failure:** the message names the expected file and the `-actual.png` and `-diff.png`
  in `test-results/visual/<test>/`; the HTML report is in `playwright-report/visual/` (in CI the
  artifact `visual-<run_id>-<attempt>`, uploaded on failure only). Diff pixels are red in the diff
  image.
- **Not covered:** other browsers, other viewports, dark mode, other locales, hover and focus styles
  beyond the autofocused input, the header (masked).

## Performance tests (`src/perf/`, `tests/perf/`, `perf/k6/`)

- **Budgets are checked against local numbers only until CI numbers exist.** The CI `perf` job
  uploads its JSON on every run; compare before changing anything. Never raise a budget to make a
  failing run pass: a slower CI run is data.
- **Project `perf`** (`npm run test:perf`; no tag, the project is the only selector): real
  backend, no mocks except the sanity test; `workers: 1`, `fullyParallel: false`, `retries: 0`
  (also on CI: a retry hides slowness). Not in `npm test`. Global setup resets the data, as in
  every run.
- **Helper** (`src/perf/index.ts`, out of `src/ui` because it asserts): `measure(n, fn, { warmup })`
  times `fn` with `performance.now()` in the test process (or takes the number `fn` returns, for
  in-page values) and returns `{ samples, summary }` (n, min, median, p95 nearest-rank, max,
  p95/median). `expectWithinBudget(measured, { median?, p95? }, label, unit)` attaches
  `perf <label>` (samples, summary, budget) as JSON, pass or fail, and fails with
  `<label> over budget (n, median, p95, p95/median; samples attached as "perf <label>")` plus one
  line per exceeded value, e.g. `median 10.161 ms > budget 1 ms`. `recordMetric()` attaches without
  asserting. `src/perf/browser.ts` reads metrics in the page: Navigation/Resource Timing (DCL, load,
  encoded bytes of the document and all resources, request count), PerformanceObserver (LCP, CLS)
  and a MutationObserver for the first added node containing a known text ("first render", no CSS
  selector, as in `untilShown()`); `armEnterToText()` times Enter keydown → the new title added, in
  the page (no Playwright polling in the number). Cold loads use the `coldContext(token?)` fixture: a
  new context per load, the JWT in localStorage, no refresh cookie (the load-time refresh fails with
  401, harmless while the JWT is valid). No new locators: renders are detected by text.
- **What is measured:** API calls through the API client (request + response + Zod parse), 5
  warmups then 30 serial samples: login, project list, tasks of a 3-task project, page 1 of a
  200-task project, create, read, patch. The task list is paginated: 50 per page (the instance
  maximum `max_items_per_page`), `per_page` above 50 is silently capped, page 5 of 200 tasks is
  empty; so page 1 costs about the same with 3 or 200 tasks. Browser: 10 cold loads each of the
  login page, List with 3 and with 50 tasks, task detail; and 10 fresh pages of Enter in "Add a
  task…" → task shown. `GET /projects` is checked for status 200 only (written before F-032: the
  unfiltered list also returns the "My Open Tasks" saved filter with a negative id).
- **Budget rule** (`src/perf/budgets.ts`, values computed by `budgetFor()`): median budget =
  max(3 × measured median, floor), p95 budget = max(3 × measured p95, floor). Floors: API 50 / 150 ms
  (3 × 6-16 ms is below one GC pause on a shared runner), page timings 500 / 1000 ms (CI parses JS
  2-3× slower; still inside the 2.5 s "good" LCP), render 200 / 400 ms (under 0.5 s), CLS 0.1 / 0.1
  (web-vitals "good"), bytes and requests none (identical in every load). Measured 2026-12-08 on the
  local Docker stack: Windows 11, Docker Desktop (VM 15 GiB), AMD Ryzen 5 7535HS, 12 logical CPUs;
  API worst of 3 rounds.

  | Metric (median / p95)   | Measured                                                                            | Budget                        |
  | ----------------------- | ----------------------------------------------------------------------------------- | ----------------------------- |
  | POST /login             | 106.2 / 108.8 ms                                                                    | 319 / 327 ms                  |
  | GET /projects           | 6.6 / 8.0 ms                                                                        | 50 / 150 ms (floor)           |
  | GET tasks (3)           | 8.0 / 9.2 ms                                                                        | 50 / 150 ms (floor)           |
  | GET tasks (200, page 1) | 9.1 / 11.3 ms                                                                       | 50 / 150 ms (floor)           |
  | POST task               | 13.2 / 21.7 ms                                                                      | 50 / 150 ms (floor)           |
  | GET task                | 6.2 / 8.3 ms                                                                        | 50 / 150 ms (floor)           |
  | PATCH task              | 16.1 / 18.0 ms                                                                      | 50 / 150 ms (floor)           |
  | login DCL / load / LCP  | 133/205, 191/275, 200/276                                                           | 500/1000, 573/1000, 600/1000  |
  | list3 DCL / load / LCP  | 133/171, 167/209, 312/364                                                           | 500/1000, 500/1000, 936/1092  |
  | list50 DCL / load / LCP | 133/160, 169/196, 316/352                                                           | 500/1000, 506/1000, 948/1056  |
  | detail DCL / load / LCP | 144/163, 187/207, 376/428                                                           | 500/1000, 560/1000, 1128/1284 |
  | API → first task render | list3 31/37, list50 74/80, detail 87/99                                             | 200/400, 222/400, 262/400     |
  | Enter → new task shown  | 43.8 / 55 ms                                                                        | 200 / 400 ms                  |
  | CLS                     | list 0, detail 0.047                                                                | 0.1, 0.1, 0.141               |
  | bytes / requests        | login 758 279 / 61, list3 886 012 / 92, list50 833 742 / 91, detail 1 010 271 / 102 | 3 × each                      |

- **Recorded, not asserted:** CLS on the login page (0 to 0.001, p95/median 1.7 at near zero),
  "first render" (navigation → first task) on every page, the number of responses matching the
  view's API path (`apiResponses`, expected 1), and the sanity test's value.
- **Known anomaly (resolved):** on CI the detail page sometimes sends an identical second
  `GET /api/v2/tasks/{id}?expand=…` (6 of 20 loads in two runs), never a write (the
  `perf detail apiRequests` log, any method). Cause unknown; not reproduced locally (110 loads,
  CPU throttled up to 6×). Timed from the last response, those loads gave a negative
  `apiToRender`, so the metric uses the **first** matching response. `apiResponses` and the
  request log are still recorded.
- **Noise:** within a run p95/median was 1.0-1.7 (API) and 1.1-1.5 (browser timings). Between
  sessions on this laptop the same probe drifted 1.3-1.5× (login 106 → 146 ms an hour later, after
  the k6 runs), which is why the factor is 3. In-runner values in the verification runs were 1.3-1.6×
  the probe's; the tightest margins were about 1.5-2× (login LCP p95, list50 API → render).
- **Sanity test** (`delay(viewTasks, 1000)`): navigation → first task ≥ 1000 ms while response →
  first task stays < 400 ms; without the delay it fails (552 ms).
- **Reading a failure:** the message lists every metric over budget for that page; the attachment
  `perf <page> <metric>` has all samples. Locally: `test-results/` and the list output; in CI: the
  `perf-<run_id>-<attempt>` artifact, `test-results/perf-results.json` (the json reporter's copy of
  every attachment) and the HTML report.
- **k6** (`perf/k6/vikunja.ts`, TypeScript run directly by k6, no build step): image
  `grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276`
  (AGPL-3.0), `--platform linux/amd64`, through `scripts/k6-docker.mjs` (same pattern as the visual
  script: `--network container:<vikunja>`, repo mounted read-only, summary to
  `.cache/perf/k6-<scenario>.json`, gitignored; exit code is k6's, 99 on a crossed threshold).
  `npm run perf:k6:smoke` (1 VU, 30 s), `perf:k6:load` (0 → 10 VUs over 30 s, 60 s at 10, 15 s
  down), `perf:k6:mix` (60 s: 8 VUs read list/get, 2 VUs create/patch). `setup()` registers one user
  per VU (at most 10) with a seeded project. Checks: status codes and shape (the created id and
  title, the read id round-trips, the patched id and priority). Thresholds: `http_req_failed` < 1 %,
  `checks` > 99 %, p95 < 150 ms per request name (3 × smoke p95 was 31-130 ms, so the floor applies).
  Types: `@types/k6` 2.4.1 (MIT, pinned), `perf/k6/tsconfig.json` (k6 types, no Node), checked by
  `npm run typecheck` and typed ESLint; the one rule off for `perf/k6/**` is
  `no-unsafe-class-instance-assignment` (`@types/k6` declares scenarios as classes, k6 takes object
  literals).
- **Data hygiene:** a load run creates about 1 400 tasks (plus users and projects). The k6 scripts do
  not reset in `teardown()`: `DELETE /api/v2/test/all` wipes everything (other runs' data, the
  workers' UI users), and it would put the testing token, a secret, into the load tool. Wipe
  afterwards with `npm run reset`; the next Playwright run's global setup resets anyway.
- **Not covered:** other browsers, real networks, throttling (CPU or network), HTTP/2 or a CDN,
  Postgres tuning, long soak runs, DB-side profiling, memory leaks in the frontend. Observation, not a
  finding: each view loads 59 JS and 19 CSS chunks over HTTP/1.1 (91-102 requests); it loads in about
  170 ms here, and its cost on a slow network was not measured.

## Code rules

- Config: import `env` from `src/config/env.ts` (Zod-validated). Reading `process.env` anywhere else is
  a lint error.
- TypeScript is strict, including `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`,
  `erasableSyntaxOnly` and `verbatimModuleSyntax`. Relative imports use the `.ts` extension so Node 24
  can run `scripts/*.ts` directly. Avoid enums, namespaces and parameter properties, which are not
  erasable. `exactOptionalPropertyTypes` currently works with Playwright's types. If it ever conflicts,
  remove it and record the exact error here.
- Cross-platform: helpers and hooks are Node only (`.mjs`, or `.ts` via Node 24 type stripping). Do not
  write bash or PowerShell scripts. Use `path.join` and `process.execPath`, and spawn without a shell.
- Line endings are LF everywhere (`.gitattributes`, `.editorconfig`, Prettier `endOfLine: lf`).

## Hooks

- `.claude/hooks/guard-secrets.mjs` (PreToolUse) blocks Read/Edit/Write of `.env*` (except
  `.env.example`), `*.pem`, `*.key` and SSH keys. It also blocks shell commands that reference `.env`,
  and any written content or command containing token patterns or values copied from `.env`. **Never
  read `.env`.** Use `.env.example` to learn the variable names.
- `.claude/hooks/lint-on-edit.mjs` (PostToolUse) runs Prettier and `eslint --fix` on the edited file.
  Remaining errors come back to Claude to fix.
- `.claude/hooks/guard-test-integrity.mjs` (PreToolUse) blocks Edit/Write/MultiEdit under `tests/`
  that **adds** a `.only(` line, or a `test.skip(`, `test.fixme(` or `test.fail(` line (also on
  `test.describe`) unless that line or the line above contains `finding(`, an `F-0NN` id or a
  `// reason:` comment. Lines that already exist are not flagged. It also blocks Bash/PowerShell
  commands with `--update-snapshots`, or with a standalone `-u` when the command runs Playwright
  (`playwright`, `npm test`, `npm run test*`), and any command that names the npm script
  `test:visual:update` (so even a `grep` for that name is blocked; use the Grep tool). Snapshot
  updates are the user's call.
- `.githooks/pre-commit` (via `pre-commit.mjs`) blocks secret files and secrets in staged lines, runs
  `check:tests` on staged test files, then runs ESLint and a Prettier check on staged files.
- Shared patterns: `scripts/lib/secret-patterns.mjs` and `scripts/lib/test-integrity.mjs` (the
  integrity rules, used by the hook, `scripts/check-test-integrity.mjs`, pre-commit and CI).

## Playwright test agents

`npx playwright init-agents --loop=claude` (Playwright 1.65.2) generated
`.claude/agents/playwright-test-{planner,generator,healer}.md`, `.mcp.json` (server `playwright-test`)
and `specs/README.md`. The agent files are kept verbatim (and Prettier-ignored) so a regeneration
diffs cleanly. Our rules live here instead.

- `.mcp.json` runs `node node_modules/playwright/cli.js run-test-mcp-server` (no shell, the pinned
  local Playwright, same on Windows and Linux). The generated `cmd /c npx ...` was Windows-only.
- `mcp__playwright-test__browser_run_code_unsafe` is denied in `.claude/settings.json`: it runs
  arbitrary code in the MCP server process.
- **Do not run the healer until Phase 7.** Its prompt marks stuck tests `test.fixme()` and tells it
  never to ask the user, which contradicts our rule that a skip needs a finding or a reason.
- **MCP writes bypass the edit hooks.** `planner_save_plan` and `generator_write_test` write files from
  the MCP server, not through Edit/Write, so `guard-secrets`, `guard-test-integrity` and `lint-on-edit`
  never see them. Enforcement for those files is `npm run check:tests`, `npm run lint`,
  `npm run format` (run it on `specs/` after planning), the pre-commit hook and CI. The hooks do fire
  for an agent's own Claude Code tool calls: on 2026-12-04 a `Read` of a nonexistent `*.key` path
  inside the planner subagent was blocked by `guard-secrets`.
- The MCP server writes page snapshots and console logs to `.playwright-mcp/`, which is ignored by git
  and Prettier; delete it when an agent session is done.
- Each `planner_setup_page`/`generator_setup_page` call runs the seed through the test runner, which
  runs `globalSetup` and therefore `resetData()`. Do not run other tests while an agent is working.
- Rules for the planner and the generator (put them in every prompt, because the agent files do not
  know them):
  - Call `planner_setup_page`/`generator_setup_page` with `project: "chromium"` and seed
    `tests/seed.spec.ts`. Without `project`, the tools use the first project in the config (`api`,
    which has no browser).
  - Selectors: `getByRole` first, then `getByLabel`, then stable ids, then visible text. Never
    `data-cy`/`data-testid` (Known unknowns #4). Prefer the page objects in `src/ui/`.
  - Tests import `test`, `expect` and `finding` only from `src/fixtures/index.ts`, never from
    `@playwright/test`.
  - No `page.click('<selector string>')`, `page.fill(...)` or other string-selector page methods. Use
    locators.
  - Plans mark each step **[API seed]** (arranged through the API fixtures) or **[UI]** (what the
    test drives and asserts).

## CI

`.github/workflows/ci.yml` (ubuntu; one run per ref, `cancel-in-progress` for pull requests only, so
runs on `main` are never cancelled; `permissions: contents: read` at the top and on every job except
`pages`, which adds `pages: write` and `id-token: write` for itself only).
The PR pipeline is `lint` + `test` (sharded) → `report` and `stack`:

1. **`lint`** (10 min): `npm ci`, lint, typecheck, format:check, check:tests. No stack, no browser.
2. **`test`** (20 min per shard, see "Known CI variance"): matrix `shard: [1, 2]` with `SHARD_TOTAL: 2`, `fail-fast: false`.
   A job cannot reach another job's containers, so **each shard brings up its own stack** (secrets
   from `scripts/ci-make-env.mjs`: random values, `::add-mask::`, no GitHub secrets;
   `docker compose up -d`, then `node scripts/wait-for-vikunja.ts`), resets it in global setup, and
   installs Chromium (`actions/cache` on `~/.cache/ms-playwright`, keyed by OS and the installed
   `@playwright/test` version; `npx playwright install --with-deps chromium` on every run, the
   browser download skipped on a cache hit). It runs
   `npm test -- --shard=<n>/<N> --reporter=blob,list`: the same projects as `npm test` (`api`,
   `chromium`, `mocked`), and the command-line reporters replace the config's for that run
   only, so `playwright.config.ts` is not forked and local `npm test` keeps `list`. `blob` writes
   the shard's report for `report`; `list` prints each test in the shard's job log. On failure: the stack
   logs (`docker compose logs --no-color --tail=200`). Always (`if: always()`, also on failure):
   uploads `blob-report/` (one `report-…-<n>.zip`) as artifact `blob-report-<n>`, kept 1 day.
   There is no `setup` project: each shard's workers register their own UI users on their own
   stack, so the merged report lists exactly the 90 tests, each once.
3. **`report`** (10 min, `needs: [test]`, `if: always()`): `npm ci` (the exact Playwright version),
   downloads every `blob-report-*` into `all-blob-reports/`, runs
   `npx playwright merge-reports --reporter=html,json,github all-blob-reports` (JSON to
   `merged-report/results.json`; merge-reports reads only the blobs, not `playwright.config.ts`, so
   no stack and no secrets), writes the job summary with `scripts/ci-report-summary.mjs` (counts,
   failed and flaky test titles, errors outside tests), and always uploads `playwright-report/` (the
   merged HTML report, with traces and screenshots) and `merged-report/` as artifact
   `playwright-report-<run_id>-<attempt>`, kept 7 days.
4. **`stack`** (the **required check** in the repo ruleset; keep the name): `needs: [lint, test]`,
   `if: always()`, and fails unless both results are `success`. A failed, cancelled or skipped
   `lint` or shard fails it; `if: always()` keeps it from being skipped (a skipped required check
   would count as passed).

**Report on GitHub Pages:** <https://adderlymh.github.io/vikunja-playwright/>. Job `pages` (`needs: [report]`) runs only on a push to `main`
when `report` succeeded (it succeeds whenever the merge does, so a main run with failed tests still
publishes), never on pull requests: their reports stay artifacts. It downloads this run's
`playwright-report-<run_id>-<attempt>`, fails if it contains a `.auth` directory or any `*.har`
file, and publishes `playwright-report/` with `actions/upload-pages-artifact` and
`actions/deploy-pages` (environment `github-pages`, concurrency group `pages`, never cancelled).
What is published: the **latest main run's merged HTML report**, overwritten on each push to
`main`. Enabled by the repo owner (Settings → Pages → Source: **GitHub Actions**); the first deploy
succeeded. If the repository ever becomes private, check who can see Pages on your plan: the report
contains source snippets and traces.

**What the published report contains (audit, 2026-12-08):** a local run with `--trace=on`, html +
blob reporters (3 API files, 3 UI files plus a deliberately failing one, 3 mocked files; 87 zips
extracted, 7 100 files searched, raw and base64): **no** `VIKUNJA_TESTING_TOKEN`,
`VIKUNJA_SERVICE_SECRET` or `VIKUNJA_DB_PASSWORD` anywhere (traces, report HTML/JSON, blob events,
attachments, stdout). The testing token is only sent by `resetData()` in global setup, which is not
traced; the other two never leave the compose file. Found and accepted (throwaway CI users, their
stack is gone after the run): the UI users' passwords (login bodies in trace actions and resources;
the owner's in every UI trace, from the worker-scoped `ownerApi` login), `Authorization: Bearer`
JWTs (trace network logs and action logs, about 880 hits), and `vikunja_refresh_token` cookies
(trace network logs). Traces also embed the repo's source files. Rerun the audit before adding
anything that sends a real secret from a test or fixture.

**Sharding does not make this suite faster.** Measured on this laptop (2026-12-08, sequential
shards against one local stack, two rounds): unsharded `npm test` 36.8 / 38.3 s; shard 1/2 10.9 /
10.1 s, shard 2/2 32.8 / 35.4 s (sum 43.7 / 45.5 s). The split is uneven (shard 1 holds the fast API
tests), so even in parallel the slowest shard takes about as long as the whole suite, and every shard
pays its own `npm ci`, browser install and stack start on CI. Sharding exists to keep the pipeline
scalable as the suite grows and to exercise report merging.

**Known CI variance (seen once):** Chromium's `install --with-deps` step in one `test` shard took
12 min 11 s, because `apt` fetched 35.1 MB at 48.7 kB/s from a slow Ubuntu mirror
(`azure.archive.ubuntu.com`); the shard's tests took 59 s and the job 13 min 41 s. The `test` job
limit is 20 minutes for that reason. If it recurs, move the browser jobs (`test`, `perf`) into the
pinned Playwright container, as `visual` does, which removes apt from the job. The job summary shows
no duration: the merged `stats.duration` spans from the first shard's start to the last shard's end,
so that run reported 780 s for 59 s of tests.

**Secrets in artifacts:** nothing writes `.auth/` any more (UI logins and passwords live in memory,
since 2026-12-09); every upload still lists `!**/.auth/**` and the `pages` job still refuses a
`.auth` directory, as backstops. HAR files stay in `.cache/har/` and are never attached. Traces (inside
the blobs and the merged HTML report) can record request headers (bearer JWTs) and login bodies of
the throwaway users; that is accepted because the stack and users exist only for that run.

**Nightly strict run** (`.github/workflows/nightly.yml`, separate from `ci.yml`, so the required
`stack` check is unaffected; not a required check). Triggers: `schedule` at 08:17 UTC daily
(outside 06:00-09:00 Pacific, not on the hour) and `workflow_dispatch` with an optional `seed`
input; nothing else. **A scheduled workflow only runs from the default branch**, so its first real
run is a manual dispatch (Actions → Nightly (strict) → Run workflow) after the Phase 6 merge.

- Jobs: `seed` (picks the shuffle seed: the `seed` input, else the run id; digits only), `test`
  (2 shards, 25 minutes each: three repeats plus the apt variance above) and `report`, with the same
  steps as `ci.yml` `test` and `report`. The steps are **duplicated on purpose** (a comment in the
  file says so): a reusable workflow called from `ci.yml` would rename its jobs to
  `<caller> / <job>`, and with them the required `stack` check. Change a step in both files.
- Command per shard: `npm test -- --shard=<n>/2 --reporter=blob,list --retries=0 --repeat-each=3
--shuffle=<seed> --trace=retain-on-failure`. No retries (overrides the config's 2 on CI), so a
  test that fails once fails the run; there is no "flaky" state left for `failOnFlakyTests`. Every
  test runs 3 times (no `setup` project), so 270 runs in all (90 tests; with 89 it was 267: 134 in
  shard 1/2 and 133 in shard 2/2, 2026-12-09). Global setup still resets once per shard.
- Traces: the config's mode is `retain-on-first-failure` (the first attempt is traced and kept only
  if it fails; retries are not traced). With `--retries=0` every attempt is a first attempt, so that
  alone would trace every run; the command still passes `--trace=retain-on-failure` explicitly, so
  the nightly does not depend on the config's mode: every test is traced, and the trace is kept for
  **failed attempts only** (in the blob and the merged report); passing tests leave none.
- **The seed:** Playwright accepts any string (`--shuffle [seed]`; it sorts test groups by SHA-1 of
  seed + test id; without a value each shard draws its own random seed). Both shards get the same
  seed from the `seed` job. It is printed in the `seed` job log, in each shard's step name and log
  (`Shuffle seed: <n>`, and the list reporter's `…, shuffle seed <n>`), and in the `report` job
  summary with the command to reproduce it. The merged report's metadata keeps only one shard's
  seed, so it is not used. **The seed fixes the order tests are handed out, not the timing or
  which worker gets which test.** A failing night is reproduced with the same seed and
  `--repeat-each=3` (`--retries=0`, `--workers=2` as on CI, optionally the same `--shard`), but it
  may not fail every time.
- Artifacts: `blob-report-<n>` (1 day) and `nightly-report-<run_id>-<attempt>` (merged HTML report
  and `merged-report/results.json`, 14 days). **Not published on Pages** (Pages shows the latest
  `ci.yml` run on `main` only). Permissions `contents: read` on every job, same pinned SHAs, no
  secrets (the same `scripts/ci-make-env.mjs` throwaway values).
- **Notifications:** none beyond GitHub's own e-mail for a failed scheduled run (sent to the user
  who last changed the cron schedule).
- Run length no longer matters for logins: every context and every `ownerApi`/`memberApi` logs
  in fresh, so a JWT (600 s) never has to outlive one test (Known unknowns #12, closed). Locally
  (2026-12-09, seed 20261209): shard 1/2 43 s (134 passed), shard 2/2 151 s (133 passed). One limit
  remains: the API project's worker-scoped `userA`/`userB` clients log in once per worker, so an
  API worker that lives longer than 600 s would get 401s (today the API shard takes about 45 s).

Job `visual` (separate, not a required check, 15-minute timeout): `npm ci`, secrets, stack up and
wait as in `test` (its own stack and data reset), then `npm run test:visual` (the same
`scripts/visual-docker.mjs` as locally, in the pinned Playwright image; no browser on the runner).
On failure only: stack logs, and an upload of `playwright-report/visual/` and `test-results/visual/`
(HTML report, expected/actual/diff PNGs) as artifact `visual-<run_id>-<attempt>`, kept 7 days. Nothing
writes `.auth/`; `!**/.auth/**` is listed as a backstop. The `test` job
never runs the visual project (`npm test` lists its projects).

Job `perf` (separate, not a required check, 20-minute timeout): `npm ci`, the same Chromium cache
and install as `test`, secrets, stack up and wait, then
`npm run test:perf -- --reporter=github,html,json` with `PLAYWRIGHT_JSON_OUTPUT_NAME=
test-results/perf-results.json` (every test's samples, summaries and budgets in one file). Always
(unless cancelled, so also on success) uploads `playwright-report/` and `test-results/` as artifact
`perf-<run_id>-<attempt>`, kept 7 days, with `!**/.auth/**` as a backstop. The perf project has no retries, also on CI. k6 is not in CI.

On CI (`CI=true`), the config uses the `github` and `html` reporters (the `test` shards replace them
with `--reporter=blob,list`; `report` produces html, json and github from the blobs), 2 workers per shard
(4 vCPUs shared with one Vikunja, one Postgres and Chromium), retries twice and sets
`failOnFlakyTests`, so a test that only passes on retry fails its shard and therefore `stack`. Traces are `retain-on-first-failure` (the first attempt is traced and kept only if it fails;
retries are not traced), screenshots `only-on-failure`, no video.
Locally it uses `list` only, default workers and no retries.

Actions are pinned by full commit SHA with the version in a comment. To update one, take the commit of
the new release tag from the action's repository and change the SHA and the comment together. There is
no Claude action.

## Known unknowns

Resolved items keep their numbers, so references elsewhere (for example "Known unknowns #4") stay valid.

1. **Resolved (2026-12-03):** `openapi/vikunja-2.8.0.json` was fetched from the pinned container (`info.version` `v2.8.0`) and replaces the try.vikunja.io copy.
2. **Resolved (2026-12-03):** `DELETE /api/v1/test/all` resets data on 2.8.0 (the reset now uses v2, see #10).
3. **Open:** whether `reset` also deletes uploaded files under `/app/vikunja/files`. Use `reset:hard` when that matters.
4. **Resolved (2026-12-03):** the login page has no `data-cy` or `data-testid` attributes. Other pages are unchecked, so keep using role, label and id selectors.
5. **Resolved (2026-12-03):** `GET /api/v2/health` exists on 2.8.0 and `stack:up` works. Whether the image has curl or wget is now #11.
6. **Resolved (2026-12-04):** yes. With `RATELIMIT_ENABLED=false`, unauthenticated routes (`/register`, `/login`) are still limited to 10 requests per 60 s per IP (fixed window, `X-Ratelimit-*` headers, then 429). A parallel API run needs about 30. `docker-compose.yml` sets `VIKUNJA_RATELIMIT_NOAUTHLIMIT: '1000'`. Findings F-012.
7. **Resolved (2026-12-03):** `resetData()` already uses v2 (`DELETE /api/v2/test/all`), so the v1 deprecation in Vikunja's docs (deprecated in 3.0, removed in 4.0) no longer affects it.
8. **Resolved (2026-12-03):** the pinned image pulls with its digest.
9. **Resolved:** the 2.8.0 image (uid 1000) crash-loops on fresh root-owned named volumes, so the test container runs as `user: '0:0'`. Since the move to PostgreSQL this applies only to `vikunja-files`. Recheck when the image tag changes.
10. **Resolved (2026-12-03):** `DELETE /api/v2/test/all` with the raw testing token in `Authorization` returned 200 on the 2.8.0 container (`npm run reset`). `PUT /api/v2/test/{table}` is documented but not yet called.
11. **Resolved (2026-12-03):** the image has no `sh`, so there is no `curl`, `wget` or shell-based healthcheck. `scripts/wait-for-vikunja.ts` (HTTP wait plus the container crash-loop check) stays the readiness check.
12. **Resolved (2026-12-09):** UI tests no longer land on `/login` after 600 s. Cause (confirmed 2026-12-07, reproduced 2026-12-08): all tests shared one storage state (`.auth/owner.json` from the `setup` project); the first page load rotated its single-use refresh cookie, so every later context sent a spent cookie (401, code 16002) and went to `/login` once its JWT expired. With `VIKUNJA_SERVICE_JWTTTLSHORT=30` (a scratch compose override) 38 of 97 runs failed on 6 workers (`--repeat-each=2`) and 20 of 49 on one worker, every one of them a shared-state test that started more than 30 s after `setup`; raising the refresh limit changed nothing (36 of 97). Fix: no `setup` project and no files; every browser context gets its own fresh API login (`uiAccounts`, `src/fixtures/index.ts`), and `ownerApi`/`memberApi` log in per test (a worker-scoped API client also failed with 401 after 30 s). Same experiment after the fix: 0 of 98 (6 workers) and 0 of 49 (one worker). Proof in the suite: `tests/ui/session/fresh-login.spec.ts` (a second context with an expired JWT and its own cookie refreshes with 200 and stays logged in), with the real refresh limit raised to 1000 in `docker-compose.yml`. Remaining limit: API-project workers (`userA`/`userB`) log in once per worker (see "CI", nightly).
13. **Open:** whether `mcp__playwright-test__browser_run_code_unsafe` can reach the file system. It is denied in `.claude/settings.json` regardless.
14. **Resolved (2026-12-04):** yes. `planner_setup_page` with `project: "chromium"` and seed `tests/seed.spec.ts` reported "Running 2 tests using 1 worker", `ok 1 [project=setup] › tests\setup\auth.setup.ts`, then paused at the end of the seed on a fresh project, logged in as the new owner. `.auth/*.json` were rewritten during the call (2026-12-03 23:54 → 2026-12-04 17:30). So the seed always runs against freshly reset data with fresh `.auth/` state. (Since 2026-12-09 there is no `setup` project and no `.auth/`: the seed logs in fresh through the fixtures.)
