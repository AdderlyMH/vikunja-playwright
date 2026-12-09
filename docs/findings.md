# Findings: spec vs reality (Vikunja 2.8.0, API v2)

The spec is `openapi/vikunja-2.8.0.json`, fetched from the pinned container. The tests assert what
the API **actually** does. Every finding has a script under `scripts/repro/` that prints the raw
exchange and ends with `REPRODUCED` or `NOT REPRODUCED`. Run it with the stack up, for example
`node scripts/repro/f-001.ts`. Each script registers its own throwaway user with a random password. Each entry below is linked from the tests that cover it through a
`finding` annotation (`finding('F-001')` in `src/fixtures/index.ts`). Observed 2026-12-03 to
2026-12-04 against `vikunja/vikunja:2.8.0` (digest pinned in `docker-compose.yml`).

The spec documents **only `default` error responses** for every operation, so no 4xx code is
documented anywhere. The codes below are what the API returned.

Severity: **High** = data loss or server error in normal use. **Medium** = a client written from
the spec would break. **Low** = surprising but easy to handle. **Info** = undocumented behaviour,
recorded so the tests can pin it.

Accessibility findings (F-020 to F-031, axe-core 4.14.1 with the WCAG 2.0/2.1/2.2 A and AA tags
plus best practices, see CLAUDE.md "Accessibility tests") use the same words, judged for the user:
**High** = a keyboard or screen-reader user cannot complete a task. **Medium** = a core control or
the main content is hard to perceive or is misreported, but the task can still be done. **Low** =
secondary content, an optional control, or a best-practice rule. The axe impact is given
separately: it rates the rule, not this app.

| ID              | Endpoint                                           | Summary                                                                                                      | Severity | Covered by                                                             |
| --------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------- |
| [F-001](#f-001) | any protected route, no or bad token               | 401 body is `{code, message}` with `application/json`, not problem+json                                      | Medium   | `auth.spec.ts`, `contracts.spec.ts`                                    |
| [F-002](#f-002) | `POST /login`                                      | Wrong password returns 403, not 401                                                                          | Low      | `auth.spec.ts`                                                         |
| [F-003](#f-003) | `POST /register`                                   | Email is required but not documented; the error message names the wrong fields                               | Low      | builders (always send email)                                           |
| [F-004](#f-004) | `PUT /projects/{id}`                               | Project PUT keeps omitted fields; it does not replace (task PUT does)                                        | Medium   | `projects.spec.ts`, `tasks.spec.ts`                                    |
| [F-005](#f-005) | `PUT /tasks/{task}/labels/bulk`                    | Response echoes stub labels (empty title, zero dates, `created_by: null`)                                    | Medium   | `labels.spec.ts`, `contracts.spec.ts`                                  |
| [F-006](#f-006) | `DELETE /tasks/{task}/labels/{label}`              | Detaching a label that is not attached returns 403, not 404                                                  | Low      | `labels.spec.ts`                                                       |
| [F-007](#f-007) | `GET` after `DELETE` of a project or task          | 404 with undocumented codes 3018 / 4040 ("in the trash")                                                     | Info     | `projects.spec.ts`, `tasks.spec.ts`                                    |
| [F-008](#f-008) | task responses                                     | Unset dates are `0001-01-01T00:00:00Z`, not null or absent; `due_date: null` clears to that                  | Low      | `tasks.spec.ts`                                                        |
| [F-009](#f-009) | `POST /register`                                   | **SQLite backend only:** registration returns 500 while another write runs                                   | Low      | `scripts/repro/f-009.ts` (not reproducible on the Postgres test stack) |
| [F-010](#f-010) | project and task routes as another user            | Always 403; bodies are inconsistent                                                                          | Info     | `permissions.spec.ts`                                                  |
| [F-011](#f-011) | `POST /projects/{project}/tasks`                   | **SQLite backend only:** concurrent task creates in one project return 500                                   | Low      | `scripts/repro/f-011.ts` (not reproducible on the Postgres test stack) |
| [F-012](#f-012) | `POST /register`, `POST /login`                    | Unauthenticated rate limit (429) applies with `RATELIMIT_ENABLED=false`                                      | Info     | CLAUDE.md Known unknowns #6                                            |
| [F-013](#f-013) | `POST /projects` (create responses)                | Create returns nanosecond timestamps and zero-time `owner` dates; reads return seconds and real dates        | Low      | `projects.spec.ts`                                                     |
| [F-014](#f-014) | `PUT /tasks/{task}`                                | Response has `created_by: null` and zero `created`; the stored task has both                                 | Medium   | `tasks.spec.ts`                                                        |
| [F-015](#f-015) | **UI behaviour:** task view saves                  | Each save sends the whole task from a stale in-memory copy; a quick second save undoes the first             | Medium   | `edit-title-description.spec.ts`, `edit-priority-due-date.spec.ts`     |
| [F-016](#f-016) | **UI behaviour:** failed task saves                | After a failed save the heading keeps the rejected title; the tab title and the stored task keep the old one | Low      | `save-failures.spec.ts` (mocked)                                       |
| [F-017](#f-017) | **UI behaviour:** List view task load              | A failed task list (500, or 401 with a rejected refresh) shows "This project is currently empty."            | Medium   | `list-failures.spec.ts` (mocked)                                       |
| [F-018](#f-018) | **UI behaviour:** save in flight, connection drops | The edit is lost without an error: no toast, the old value comes back, nothing is retried                    | Medium   | `offline.spec.ts` (mocked)                                             |
| [F-019](#f-019) | **UI behaviour:** dead session                     | 401 with a rejected refresh never sends the user to `/login`; every action fails with the raw API message    | Low      | `list-failures.spec.ts` (mocked)                                       |
| [F-020](#f-020) | **UI a11y:** task view                             | Task index, field labels, "Edit" and "Delete" fail colour contrast (2.3:1 to 4.39:1)                         | Medium   | `axe-scans.spec.ts`                                                    |
| [F-021](#f-021) | **UI a11y:** sidebar                               | Active project title (4.15:1) and "Powered by Vikunja" (1.33:1) fail colour contrast                         | Low      | `axe-scans.spec.ts`                                                    |
| [F-022](#f-022) | **UI a11y:** login and register                    | "Show the password" toggle is 20 × 24 px, below the 24 × 24 px target size                                   | Low      | `axe-scans.spec.ts`                                                    |
| [F-023](#f-023) | **UI a11y:** "Add a task…"                         | The magic-prefix help icon button is 16 × 16 px, below the 24 × 24 px target size                            | Low      | `axe-scans.spec.ts`                                                    |
| [F-024](#f-024) | **UI a11y:** List view due date                    | `<time aria-expanded="false">`: aria-expanded is not allowed on `<time>`                                     | Low      | `axe-scans.spec.ts`                                                    |
| [F-025](#f-025) | **UI a11y:** List view task list                   | Tasks are `<div>`s directly in a `<ul>`: announced as a list without items                                   | Medium   | `axe-scans.spec.ts`                                                    |
| [F-026](#f-026) | **UI a11y:** task view comment editor              | Editor is a `<div contenteditable aria-label>` without a role: not exposed as a named textbox                | Medium   | `axe-scans.spec.ts`                                                    |
| [F-027](#f-027) | **UI a11y:** login and register                    | No level-one heading; the "Welcome Back!" side panel is outside every landmark                               | Low      | `axe-scans.spec.ts`                                                    |
| [F-028](#f-028) | **UI a11y:** Filters dialog                        | Card header and footer are banner and contentinfo landmarks nested in another landmark                       | Low      | `axe-scans.spec.ts`                                                    |
| [F-029](#f-029) | **UI a11y:** offline screen                        | No main landmark; the whole message is outside every landmark                                                | Low      | `axe-scans.spec.ts`                                                    |
| [F-030](#f-030) | **UI a11y:** List view loading                     | The loading state is a CSS spinner only: no `aria-busy`, progressbar or status text                          | Low      | `loading-state.spec.ts`                                                |
| [F-031](#f-031) | **UI a11y:** focus after a view change             | Opening a task drops focus; Escape on the share dialog puts it on "Add a task…", not on the opener           | Low      | `keyboard.spec.ts`                                                     |
| [F-032](#f-032) | `GET /projects` (unfiltered)                       | Saved filters come back as pseudo-projects with negative ids, on every page, not counted in `total`          | Medium   | `projects.spec.ts`                                                     |
| [F-033](#f-033) | **UI behaviour:** add during the List's first load | A task added before the first task list arrives is never shown; the older list wins until a reload           | Medium   | `stale-list-overwrite.spec.ts` (mocked)                                |

33 findings: 0 High, 12 Medium, 18 Low, 3 Info. F-015 to F-019 and F-033 are UI behaviour of the
2.8.0 frontend; F-016 to F-019 were observed with failures **forced** through `page.route` or offline
mode, and F-033 with an order forced through `page.route`, the first task list's real answer
delivered late (see each entry). F-020 to F-031 are accessibility problems of the 2.8.0 frontend, observed on 2026-12-07
(Chromium, 1280 × 720, en-US); the axe ones were identical in every probe run (see each entry).

---

## F-001

**Endpoint:** any protected route without a valid token, e.g. `GET /api/v2/projects`, `GET /api/v2/user`.
**Spec says:** errors are `application/problem+json` with schema `VikunjaErrorModel`
(`status`, `title`, `detail`, `code`, ...).
**Actual:** `401` with `Content-Type: application/json` and the v1 error shape. The same happens with a
garbage token.
**Severity:** Medium. A client that parses errors as problem+json gets no `status` or `detail`.

```http
GET /api/v2/projects
→ 401 Content-Type: application/json
{"code":11,"message":"missing, malformed, expired or otherwise invalid token provided"}
```

The client parses this with `LegacyErrorSchema` (`response.legacyError()`).

**Reproduce:** `node scripts/repro/f-001.ts`. By hand: `GET /api/v2/projects` with no
`Authorization` header, and `GET /api/v2/user` with `Authorization: Bearer not-a-real-token`. Both return
`401` with `Content-Type: application/json` and `{"code":11,"message":"missing, malformed, expired or
otherwise invalid token provided"}`.

## F-002

**Endpoint:** `POST /api/v2/login`
**Spec says:** only `default` → `VikunjaErrorModel`. No status code.
**Actual:** wrong credentials return `403 Forbidden` (HTTP semantics suggest 401), as problem+json.
**Severity:** Low.

```http
POST /api/v2/login  {"username":"<existing user>","password":"<redacted>"}
→ 403 application/problem+json
{"title":"Forbidden","status":403,"detail":"Wrong username or password.","code":1011}
```

**Reproduce:** `node scripts/repro/f-002.ts`. By hand: register a throwaway user, then
`POST /api/v2/login` with its username and a different random password. Result: `403` with `code: 1011`.

## F-003

**Endpoint:** `POST /api/v2/register`
**Spec says:** `RegisterUserRequest` has `email` (maxLength 250). No field is marked `required`.
**Actual:** without `email` the request fails with `400`, and the message blames the username and password:

```http
POST /api/v2/register  {"username":"probe-…","password":"<redacted>"}
→ 400 application/problem+json
{"status":400,"title":"Bad Request","detail":"Please specify a username and a password.","code":1004}
```

**Severity:** Low. `buildUserCredentials()` always sends an email. Related: a duplicate username returns
`400` code 1001. A short password returns `422` with
`errors: [{"location":"body.password","message":"expected length >= 8"}]`.

**Reproduce:** `node scripts/repro/f-003.ts`. By hand:
`POST /api/v2/register {"username":"<unique>","password":"<random, 8+ chars>"}` with no `email`.
Result: `400`, `code: 1004`, `detail: "Please specify a username and a password."`.

## F-004

**Endpoint:** `PUT /api/v2/projects/{id}`
**Spec says:** "Replaces a project's fields. … Use PATCH for a partial update." CLAUDE.md: "PUT replaces".
**Actual:** fields left out of the body keep their old values, so project PUT behaves like a partial
update. `PUT /api/v2/tasks/{task}` **does** replace: an omitted `description` becomes `""` and
`priority` becomes `0`. The two resources behave differently.
**Severity:** Medium. A client cannot clear a project field by omitting it, and the same verb means
different things on the two resources.

```http
POST /api/v2/projects  {"title":"p-…","description":"original description"}   → 201
PUT  /api/v2/projects/{id}  {"title":"renamed-…"}
→ 200 {"title":"renamed-…","description":"original description", …}

POST /api/v2/projects/{p}/tasks  {"title":"t","description":"orig","priority":3}   → 201
PUT  /api/v2/tasks/{id}  {"title":"renamed"}
→ 200, then GET /tasks/{id} → {"title":"renamed","description":"","priority":0, …}
```

`projects.spec.ts` asserts that the omitted description is kept. `tasks.spec.ts` asserts that it is reset.

**Reproduce:** `node scripts/repro/f-004.ts`. By hand, as a throwaway user:

1. `POST /api/v2/projects {"title":"<unique>","description":"original description"}`
2. `PUT /api/v2/projects/{id} {"title":"<new>"}`, then `GET /api/v2/projects/{id}`: the description is still
   `"original description"`.
3. For comparison, create a task with a description and `priority: 3`, then `PUT /api/v2/tasks/{id}` with
   only a title, then `GET`: the description is `""` and the priority is `0`.

## F-005

**Endpoint:** `PUT /api/v2/tasks/{task}/labels/bulk`
**Spec says:** "Returns the resulting label set." Response `LabelTaskBulk.labels` is an array of `Label`,
where `created_by` is a `User` (not nullable).
**Actual:** the response echoes the request ids with every other field empty or zeroed, and
`created_by: null`. The stored labels are correct, as `GET /tasks/{task}/labels` shows.
**Severity:** Medium. The response is not the resulting label set, and `created_by: null` violates the schema.

```http
PUT /api/v2/tasks/{task}/labels/bulk  {"labels":[{"id":2},{"id":3}]}
→ 200
{"labels":[
  {"id":2,"title":"","description":"","hex_color":"","created_by":null,"created":"0001-01-01T00:00:00Z","updated":"0001-01-01T00:00:00Z"},
  {"id":3,"title":"","description":"","hex_color":"","created_by":null,"created":"0001-01-01T00:00:00Z","updated":"0001-01-01T00:00:00Z"}]}
```

`LabelTaskBulkSchema` only checks `labels[].id`.

**Reproduce:** `node scripts/repro/f-005.ts`. By hand, as a throwaway user, create a project, a task
and two labels. Then `PUT /api/v2/tasks/{task}/labels/bulk {"labels":[{"id":L1},{"id":L2}]}`: the
response labels have `title: ""`, `created_by: null` and zero dates. `GET /api/v2/tasks/{task}/labels`
then shows the real labels.

## F-006

**Endpoint:** `DELETE /api/v2/tasks/{task}/labels/{label}`
**Spec says:** "Detaches a label from the given task." Documents 204 only.
**Actual:** the first detach returns `204`. Detaching a label that is not (or no longer) on the task,
as the task's owner, returns `403` instead of `404`.
**Severity:** Low. It looks like a permission problem when the resource is missing.

```http
DELETE /api/v2/tasks/{task}/labels/{label}   (second time)
→ 403 application/problem+json  {"status":403,"title":"Forbidden","detail":"Forbidden"}
```

**Reproduce:** `node scripts/repro/f-006.ts`. By hand, as a throwaway user:
`POST /api/v2/tasks/{task}/labels {"label_id":L}` → 201. Then `DELETE /api/v2/tasks/{task}/labels/{L}` → 204,
and the same `DELETE` again → `403 {"detail":"Forbidden"}`.

## F-007

**Endpoint:** `GET /api/v2/projects/{id}` and `GET /api/v2/tasks/{task}` after `DELETE`
**Spec says:** DELETE "moves … to the trash" (204). The status of a later GET is not documented.
**Actual:** `404` with codes that only appear here: project `3018` "This project is in the trash.
Restore it first.", task `4040` "This task is in the trash." An unknown id returns `404` with
`3001` / `4002`.
**Severity:** Info.

**Reproduce:** `node scripts/repro/f-007.ts`. By hand, as a throwaway user, create a project and a
task. `DELETE` the task, then `GET` it → `404` code 4040. `DELETE` the project, then `GET` it → `404`
code 3018.

## F-008

**Endpoint:** task responses (`POST /projects/{project}/tasks`, `GET /tasks/{task}`, lists)
**Spec says:** `done_at` (date-time): "When the task was marked as done." The same applies to `due_date`,
`start_date` and `end_date`.
**Actual:** an unset date is the Go zero time `"0001-01-01T00:00:00Z"`, not null or absent. After
`done: true`, `done_at` holds the real time. `due_date` (a non-nullable string in the spec) also
accepts `null`, on create and in a merge patch, and stores the zero time: that is how a due date is
cleared (checked 2026-12-06).
**Severity:** Low. Clients must treat the zero time as "unset".

**Reproduce:** `node scripts/repro/f-008.ts`. By hand, as a throwaway user, create a task with only
a title. The response has `done_at`, `due_date`, `start_date` and `end_date` all set to
`"0001-01-01T00:00:00Z"`. `POST` a task with `"due_date": null`, or `PATCH` (merge patch) a task that
has a due date with `{"due_date": null}`: both return 2xx with `due_date` `"0001-01-01T00:00:00Z"`.

## F-009

**Endpoint:** `POST /api/v2/register`
**Spec says:** 201 with the user.
**Actual:** **only on the SQLite backend** (Vikunja's default, which this suite used until 2026-12-04),
a registration fails with a generic 500 whenever another write runs at the same moment. Writes include
another registration, a login or a project create. Reads do not trigger it. The container log shows
the cause, one line per failure: `level=ERROR msg="v2: internal server error: database is locked"`.
SQLite allows a single writer, so the registration's write cannot get the lock. On PostgreSQL, which
the test stack now uses, it does not happen.
**Severity:** Low (was High). It affects SQLite deployments with concurrent sign-ups. Vikunja's docs
recommend MySQL or PostgreSQL "with more than a handful of users".

| One `POST /register` (20 rounds each) beside … | SQLite                               | PostgreSQL 18.7 |
| ---------------------------------------------- | ------------------------------------ | --------------- |
| 6 concurrent project creates (other user)      | 500 × 20                             | 201 × 20        |
| 1 concurrent login                             | 500 × 14, 201 × 6                    | 201 × 20        |
| 6 concurrent reads                             | 201 × 20                             | 201 × 20        |
| nothing (serial)                               | 201 × 20                             | 201 × 20        |
| 2 / 4 / 8 registrations at once                | 2 at once: one 500 in each of 3 runs | 201 for all     |

On SQLite the API gates failed only with this 500: `npm run test:api` 27 passed / 10 failed,
`--repeat-each=3 --workers=4 --shuffle` 69 / 42. That was even with a cross-worker lock around
registration, because other workers' writes still collided. On PostgreSQL, without any lock, both gates
passed: 37/37 and 111/111, twice.

```http
POST /api/v2/register   (SQLite, while another client creates projects)
→ 500 application/problem+json
{"title":"Internal Server Error","status":500,"detail":"unexpected error occurred"}
```

**Reproduce:** `node scripts/repro/f-009.ts [rounds=20]`. It registers a throwaway user, then sends one
registration per round beside 6 project creates, beside 1 login, beside 6 reads, and alone. It prints a
status tally for each case. On the current Postgres stack it ends with `NOT REPRODUCED (0 of 80 …)`.

To reproduce on SQLite (throwaway local change, not to be committed):

1. In `docker-compose.yml`, set `VIKUNJA_DATABASE_TYPE: sqlite` on the `vikunja` service. The image
   then uses its default `VIKUNJA_DATABASE_PATH=/db/vikunja.db` inside the container. The other
   `VIKUNJA_DATABASE_*` values are ignored for SQLite.
2. `docker compose up -d --force-recreate vikunja`, then `node scripts/wait-for-vikunja.ts`.
3. Run the script below. To see the cause, check `docker logs vikunja-e2e-vikunja-1` for `database is locked`.
4. Revert the line and run `docker compose up -d --force-recreate vikunja` again.

## F-010

**Endpoint:** project and task routes when user B targets user A's data
**Spec says:** nothing beyond `default`.
**Actual (asserted in `permissions.spec.ts`):**

| Request by B on A's resource             | Status | Body                                                                     |
| ---------------------------------------- | ------ | ------------------------------------------------------------------------ |
| `GET /projects/{id}`                     | 403    | `detail: "You don't have the permission to see this"`, no `code`         |
| `PUT /projects/{id}`                     | 403    | `detail: "Forbidden"`, no `code`                                         |
| `PATCH /projects/{id}`                   | 403    | `detail: "You don't have the permission to see this"`                    |
| `DELETE /projects/{id}`                  | 403    | `detail: "Forbidden"`                                                    |
| `GET /tasks/{task}`                      | 403    | `detail: "You don't have the permission to see this"`                    |
| `PUT` / `PATCH` / `DELETE /tasks/{task}` | 403    | like the project rows                                                    |
| `GET /projects/{id}/tasks`               | 403    | `detail: "This user does not have access to the project."`, `code: 7003` |
| `POST /projects/{id}/tasks`              | 403    |                                                                          |
| `GET /projects?q=<A's title>`            | 200    | A's project not listed                                                   |

**Severity:** Info. Access is denied correctly, and 403 (not 404) confirms that the id exists.
The `detail` and `code` values are inconsistent between routes.

**Reproduce:** `node scripts/repro/f-010.ts`. It registers two throwaway users. A creates a
project and a task, and B sends each request in the table above. It prints status, `detail` and
`code` per request. By hand: the same requests with B's token on A's ids.

## F-011

**Endpoint:** `POST /api/v2/projects/{project}/tasks`
**Spec says:** 201 with the task.
**Actual:** **only on the SQLite backend:** concurrent task creates in the same project fail with 500
("unexpected error occurred"). The cause is the same as F-009: SQLite's single writer ("database is
locked"). On PostgreSQL all of them succeed, and every task gets a distinct per-project `index`, so
there is no index race either.
**Severity:** Low (was High). It only matters for SQLite deployments.

| 12 concurrent task creates in one project | SQLite                                          | PostgreSQL 18.7         |
| ----------------------------------------- | ----------------------------------------------- | ----------------------- |
| round 1                                   | 201 × 3, 500 × 9                                | 201 × 12 (indexes 1–12) |
| round 2                                   | not run (the rate limit blocked it at the time) | 201 × 12 (indexes 1–12) |
| round 3                                   | not run                                         | 201 × 12 (indexes 1–12) |

On SQLite, 12 concurrent project creates (3 users) and 12 concurrent label creates all succeeded.

**Reproduce:** `node scripts/repro/f-011.ts [rounds=3] [concurrency=12]`. In each round it creates a
project, sends the task creates at once, and prints the status tally and the stored task count. On the
current Postgres stack it ends with `NOT REPRODUCED (0 of 36 …)`.

To reproduce on SQLite (throwaway local change, not to be committed):

1. In `docker-compose.yml`, set `VIKUNJA_DATABASE_TYPE: sqlite` on the `vikunja` service. The image
   then uses its default `VIKUNJA_DATABASE_PATH=/db/vikunja.db` inside the container. The other
   `VIKUNJA_DATABASE_*` values are ignored for SQLite.
2. `docker compose up -d --force-recreate vikunja`, then `node scripts/wait-for-vikunja.ts`.
3. Run the script below. To see the cause, check `docker logs vikunja-e2e-vikunja-1` for `database is locked`.
4. Revert the line and run `docker compose up -d --force-recreate vikunja` again.

## F-012

**Endpoint:** unauthenticated routes (`POST /register`, `POST /login`)
**Spec says:** nothing about 429 or rate-limit headers.
**Actual:** with `VIKUNJA_RATELIMIT_ENABLED=false`, unauthenticated requests are still limited to
**10 per 60 s per IP** (fixed window). Responses carry `X-Ratelimit-Limit: 10`,
`X-Ratelimit-Remaining` and `X-Ratelimit-Reset` (epoch seconds). Over the limit → `429`.
`GET /info` carries no rate-limit headers.
**Severity:** Info. `docker-compose.yml` sets `VIKUNJA_RATELIMIT_NOAUTHLIMIT=1000` for the test
container. See CLAUDE.md Known unknowns #6.

**Reproduce:** `node scripts/repro/f-012.ts`. It sends one failed login and prints the
`X-Ratelimit-*` headers, so on the test stack you will see `X-Ratelimit-Limit=1000`. If the reported limit is
50 or less, it sends limit + 1 failed logins and expects a 429. To see the default behaviour, remove
`VIKUNJA_RATELIMIT_NOAUTHLIMIT` from `docker-compose.yml`, run
`docker compose up -d --force-recreate vikunja`, run the script, then restore the line and recreate again.

## F-013

**Endpoint:** `POST /api/v2/projects` (the same pattern shows on other create responses)
**Spec says:** `created`, `updated` (date-time) and a nested `owner` `User`, the same as `GET /projects/{id}`.
**Actual:** the create response carries the in-memory values. Timestamps have nanosecond precision
(`2026-12-04T00:58:45.447936779Z`) and `owner.created` / `owner.updated` are the zero time
`0001-01-01T00:00:00Z`. A read of the same project returns whole seconds (`2026-12-04T00:58:45Z`)
and the owner's real dates.
**Severity:** Low. A create response and a read of the same entity are not deep-equal. Tests compare
stable fields (`tests/api/support/compare.ts`).

**Reproduce:** `node scripts/repro/f-013.ts`. By hand, as a throwaway user:
`POST /api/v2/projects {"title":"<unique>"}`, then `GET /api/v2/projects/{id}`. Compare `created`: nanoseconds
in the create response, whole seconds in the read. Compare `owner.created`: zero time in the create
response, a real date in the read.

## F-014

**Endpoint:** `PUT /api/v2/tasks/{task}`
**Spec says:** 200 with `Task`, whose `created_by` is a `User` (not nullable) and `created` is
"set by the server".
**Actual:** the response has `"created_by": null` and `"created": "0001-01-01T00:00:00Z"`. A `GET` right
after returns the real creator and creation time, so the stored data is fine. PATCH responses are
correct.
**Severity:** Medium. `null` violates the schema, and a client that updates its cache from the PUT
response loses the creator.

```http
PUT /api/v2/tasks/29  {"title":"renamed-…"}
→ 200 {"id":29,"title":"renamed-…","description":"",…,"created":"0001-01-01T00:00:00Z","updated":"2026-12-04T01:08:31Z",…,"created_by":null}
```

The client parses this response with `TaskReplaceResponseSchema` (`created_by` nullable, without the
`satisfies` check, because the spec does not allow it).

**Reproduce:** `node scripts/repro/f-014.ts`. By hand, as a throwaway user, create a project and a
task. `PUT /api/v2/tasks/{id} {"title":"<new>"}` → the response has `created_by: null` and
`created: "0001-01-01T00:00:00Z"`. `GET /api/v2/tasks/{id}` → the real creator and creation time.

## F-015

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-07.
**Endpoint:** `PATCH /api/v2/tasks/{id}`, as the task detail view sends it.
**Spec says:** nothing relevant: the API applies the patch it gets, which is correct.
**Actual:** every save in the task view (title, description, priority, due date) sends the
**whole task** as `application/json-patch+json`: one `add` op each for `title`, `description`,
`done`, the dates, `priority` and so on, taken from the app's in-memory copy. The app updates that copy
only after it has processed the previous save's response (8-42 ms after the response arrives). A save
sent in that window carries the old values and undoes the earlier edit:

- rename, then a description save sent before the rename's response is processed → the stored title
  is the **old** one (20/20 in a probe; when the stale response arrives, the UI also shows the old title
  again in `document.title`);
- description save, then a rename sent before the description's response is processed → the stored
  description is **empty** again (20/20);
- priority, then the Due Date dialog opened before the priority response is processed → the late
  update **closes the dialog** and the due date is never saved (24/24, with the priority response
  delayed 400 ms).

Each save's own response is a 2xx, so waiting for the response is not enough. Signals that fire only
after the app has applied a save (checked by saving again in the same task as the signal: 120/120 kept
the earlier edit): `document.title` becomes `<title> | Vikunja` after a rename; "Saved!" is added to
the Description section after a description save; the toast "The task was saved successfully." is
added after a priority or due-date save. That toast lasts about 4 s, and a second save while it is
shown adds no new one.
**Severity:** Medium. A user who edits two fields quickly on a slow connection can lose the first
edit, with no error. In the tests it showed as rare CI flakes: the renamed title lost after a reload,
and the Due Date dialog closing.

The page objects gate on those signals (`untilShown()` in `src/ui/api-wait.ts`, `TaskDetail.rename`,
`setDescription`, `choosePriority`). `chooseDueDate` has no usable signal after `choosePriority`,
so the tests check every field through the API after a reload.

**Reproduce:** `node scripts/repro/f-015.ts` (needs a browser: it uses the local Playwright
Chromium). It types a description, wraps the page's `fetch` so that Save is clicked the moment the
rename's PATCH response resolves, renames the task, then prints both PATCH bodies and the stored task:
the second PATCH carries the old title, and the stored title is the old one.

## F-016

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-07.
**Endpoint:** `PATCH /api/v2/tasks/{id}` (rename in the task view), `POST /api/v2/projects/{id}/tasks/bulk`
(List view "Add a task…").
**Spec says:** nothing about the UI.
**Actual:** when a rename fails (500, 403, or a network error), the task view:

- keeps the **rejected title in the heading** (`h1` "Title"), with nothing marking it as unsaved once
  the error toast (about 11 s) is gone;
- keeps the **old title** in `document.title` ("<old> | Vikunja") and in the stored task;
- sends the **old title** with the next save of another field (priority), so the rejected text is
  silently dropped; a reload shows the old title;
- shows the error toast **twice** ("Error unexpected error occurred ×2") for one failed PATCH, while a
  failed create (bulk POST 500) and a failed toggle-done (PATCH 500) show it once.

The toast messages are the API's `detail` ("unexpected error occurred", "You don't have the
permission to see this") or the browser's "Failed to fetch" for a network error. A failed create
handles the failure well: the text box keeps the title, no task is listed, and Enter again creates
exactly one task.

**How it was observed:** the failures were **forced with `page.route`**: the request was answered
with the API's real 500 body (F-009), the 403 body captured from a real non-owner PATCH (F-010), or
aborted. A natural 500 could not be produced on the Postgres test stack. So this shows how the UI
handles a failed save when one happens (an overloaded server, an expired permission, a dropped
connection), not how often the server fails. Service workers are blocked in these runs (see
CLAUDE.md "Mocked tests"), so the route sees every request.
**Severity:** Low. Nothing wrong is stored, and an error toast does show; but the heading misleads
the user about what was saved until a reload, and it only matters when a save fails, which is rare.

**Reproduce:** `node scripts/repro/f-016.ts` (needs a browser: it uses the local Playwright
Chromium). It renames a task with the PATCH forced to 500 and prints the heading, `document.title`,
the stored title and the toast; then saves a priority without the mock and prints the title that PATCH
sent; then forces a create and a toggle-done to 500 and prints their toasts.

## F-017

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-07.
**Endpoint:** `GET /api/v2/projects/{id}/views/{view}/tasks`, as the List view loads it.
**Spec says:** nothing about the UI.
**Actual:** when the List view's task request fails, the app retries it once after about 1 s; when the
retry fails too, it shows an error toast **and the empty state "This project is currently empty." with
a "Create a task." button**, for a project that has tasks:

- 500 → toast "Error unexpected error occurred ×2" plus the empty state;
- 401 with every token refresh rejected (a dead session, see F-019) → toast "Error missing, malformed,
  expired or otherwise invalid token provided ×2" plus the empty state.

While the request is only slow, the empty state is **not** shown (the view waits with a CSS-only
spinner), and a successful empty answer shows the same empty state correctly. Switching to another
view and back reloads the list and shows the tasks again.
**How it was observed:** the failures were **forced with `page.route`**: the request was answered with
the API's real 500 body (F-009) or the auth middleware's real 401 body (F-001), and the refresh with
the real 401 for a spent cookie (code 16002). A natural 500 could not be produced on the Postgres test
stack, so how often the server fails this request is not verified; this shows only what the UI does
when it does.
**Severity:** Medium. The page tells the user that their project is empty, which invites duplicate
tasks or the belief that data was lost; a toast appears, but it disappears after about 11 s while the
empty state stays. Any failed list load (server error, dead session) triggers it.

**Reproduce:** `node scripts/repro/f-017.ts` (needs a browser). It creates a project with two tasks,
opens its List view once with the task list forced to 500 and once with a forced 401 plus a rejected
refresh, and prints whether the empty state is shown, the task link count, the list calls (2: one
retry) and the toast.

## F-018

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-07.
**Endpoint:** `PATCH /api/v2/tasks/{id}` (rename in the task view).
**Spec says:** nothing about the UI.
**Actual:** when the connection drops while a title save is in flight, the edit is **lost without an
error**: the app shows "You are offline." while offline; when the connection is back, the task view
shows the **old** title again, no error toast is shown (not even a short-lived one), the save is not
retried, and the stored title is unchanged. Reproduced in 20 of 20 rounds (10 with
`internetdisconnected`, 10 with `connectionreset`).

A save that fails while the connection is up (500, 403, `route.abort('failed')`) does show an error
toast (F-016); only the offline case is silent.
**How it was observed:** **forced**: the PATCH was held at `page.route` before it reached the server,
the browser context was put offline (`context.setOffline(true)`), and the held request was aborted
with a network error code; then the context went back online. A real outage, flaky Wi-Fi or a
mobile connection were not tested, and neither was a request that had already reached the server
when the connection dropped (then the server may have stored it).
**Severity:** Medium. The user's edit is gone and nothing says so (the revert to the old title is the
only hint). It needs the connection to drop during the short window of a save, which is rare on a
desktop but plausible on mobile.

**Reproduce:** `node scripts/repro/f-018.ts [rounds=10]` (needs a browser). Each round renames a task
with the PATCH held, goes offline, aborts the held request, goes back online and prints the error
toasts counted, the heading, the stored title and the PATCHes sent after reconnecting, once per abort
code. It prints REPRODUCED when at least 80 % of the rounds lose the edit silently.

## F-019

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-07.
**Endpoint:** any API call that answers 401 while `POST /api/v2/user/token/refresh` also answers 401.
**Spec says:** nothing about the UI.
**Actual:** with a dead session (the JWT in localStorage is still unexpired, but the API answers 401
and the refresh is rejected), the app **stays on the page** and never goes to `/login`:

- a 401 on the List view's task list → one refresh after each 401, one retry of the list, then the
  raw message "missing, malformed, expired or otherwise invalid token provided ×2" and the empty
  state (F-017);
- a 401 on a save (toggle done) → one refresh, the checkbox is unticked again, the same raw message;
  the save is not retried.

Every further action fails the same way until the user reloads or logs in by hand. By contrast, an
**expired** JWT in localStorage with a rejected refresh does go to `/login` (checked by
`session-expiry.spec.ts`).
**How it was observed:** **forced with `page.route`**: the 401s are the real bodies (F-001 for the
data call, code 16002 for the refresh). A session that dies naturally while its JWT is still valid
(a server-side logout, a changed service secret, a revoked token) was not reproduced.
**Severity:** Low. Nothing is stored wrongly and an error shows; but the message is technical and
nothing leads the user to log in again. It needs the session to die while the 600 s JWT is still
valid, which is uncommon.

**Reproduce:** `node scripts/repro/f-019.ts` (needs a browser). It opens a project with the task list
forced to 401, then ticks a task with its PATCH forced to 401, both with the refresh rejected, and
prints the URL after the toast (plus 3 s), the refresh calls and the toast.

## F-020

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `color-contrast`, WCAG 2.1 SC 1.4.3 Contrast (Minimum), level AA. **axe impact:** serious.
**Where:** the task view (`/tasks/{id}`), on its grey `#f3f4f6` background, 5 nodes:

- the task index "#n" in the header: `#9ca3af`, 2.3:1 (large text, 3:1 needed);
- the field labels "Priority" and "Due Date" above their controls: `#9ca3af`, 2.3:1;
- the description's "Edit" button: `#6b7280`, 4.39:1;
- the "Delete" action text: `#ff4136`, 3.14:1 (bold 13.6 px, so 4.5:1 is needed).

The same scan also reports "Powered by Vikunja" in the sidebar (F-021), so the test records 6
`color-contrast` nodes for this state.
**User impact:** low-vision users can hardly read the field labels and the Delete action on every task.
**Severity:** Medium. These are labels of core controls and a destructive action, not decoration;
2.3:1 is far below 4.5:1. The controls themselves have accessible names ("Priority" combobox), so
screen-reader users are not affected.

**Reproduce:** `node scripts/repro/f-020.ts` (needs a browser). It opens a task with a description,
a priority and a due date, runs axe's `color-contrast` rule and prints every node with its ratio.

## F-021

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `color-contrast`, WCAG 2.1 SC 1.4.3, level AA. **axe impact:** serious.
**Where:** the sidebar, 2 nodes: the active project's title (`#126cfd` on `#f3f4f6`, 4.15:1) and the
"Powered by Vikunja" link (`#d1d5db` on `#f3f4f6`, 1.33:1). In the task view only the second shows
(no project is active there).

axe reports these only where it can determine the background: on a page that scrolls (the List view
with 4 or more tasks, the Table view, the Kanban view) it lists the sidebar texts as "needs review"
("overlapped by another element") instead. So the empty project, the List with 3 tasks and the
held List show the violation, the Table and Kanban scans do not; the colours are the same everywhere.
**User impact:** low-vision users may miss which project is open; the footer link is close to invisible.
**Severity:** Low. The active title is just below the threshold, and the footer link is secondary.

**Reproduce:** `node scripts/repro/f-021.ts` (needs a browser). It opens an empty project and runs
axe's `color-contrast` rule; both sidebar nodes are printed with their ratios.

## F-022

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `target-size`, WCAG 2.2 SC 2.5.8 Target Size (Minimum), level AA. **axe impact:** serious.
**Where:** the "Show the password" toggle in the password field of `/login` and `/register`, 1 node
per page: 20 × 24 px, and its safe clickable space has a diameter of 20 px (24 px needed).
**User impact:** users with tremor or on touch screens can miss the toggle and hit the field instead.
**Severity:** Low. The toggle is an optional aid; the password can be typed without it.

**Reproduce:** `node scripts/repro/f-022.ts` (needs a browser). It runs axe's `target-size` rule on
`/login` and `/register` and prints the toggle's size.

## F-023

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `target-size`, WCAG 2.2 SC 2.5.8, level AA. **axe impact:** serious.
**Where:** the small icon button next to "Add a task…" ("Use magic prefixes to define due dates, assignees
and other task properties."), 1 node in the List, Table, empty and loading List states: 16 × 16 px.
**User impact:** the help for quick-add prefixes is hard to hit with a finger or an unsteady hand.
**Severity:** Low. It opens help text; creating a task does not need it.

**Reproduce:** `node scripts/repro/f-023.ts` (needs a browser). It opens an empty project and runs
axe's `target-size` rule.

## F-024

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `aria-allowed-attr`, WCAG 2.0 SC 4.1.2 Name, Role, Value, level A. **axe impact:** critical.
**Where:** the List view, one node per task with a due date: the date is
`<time datetime="…" aria-expanded="false">Due in 2 months</time>` inside the "Due in 2 months" button
(which opens the date picker). `aria-expanded` is not allowed on `<time>`; it belongs on the button.
**User impact:** the button does not expose its expanded state; the stray attribute on the text may
be read as a collapsed state by some screen readers, or ignored.
**Severity:** Low. The button still works and is named; only the state information is misplaced.
axe rates every disallowed ARIA attribute as critical regardless of its effect.

**Reproduce:** `node scripts/repro/f-024.ts` (needs a browser). It opens a List with one dated task
and runs axe's `aria-allowed-attr` rule.

## F-025

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `list`, WCAG 2.0 SC 1.3.1 Info and Relationships, level A. **axe impact:** serious.
**Where:** the List view's task list: `<ul class="tasks">` whose children are `<div>`s (the task rows),
with no `<li>`; 1 node. Playwright finds 0 `listitem`s in it (CLAUDE.md "Fallback locators": "Rows are
`div`s inside `ul.tasks`").
**User impact:** screen readers announce a list without items, so users get no task count and cannot
move from task to task with list navigation.
**Severity:** Medium. It is the main content of the List view; each task's checkbox and link are still
reachable with Tab, so no task is blocked.

**Reproduce:** `node scripts/repro/f-025.ts` (needs a browser). It opens a List with 3 tasks, prints
the number of list items (0) and runs axe's `list` rule.

## F-026

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rule:** axe `aria-prohibited-attr`, WCAG 2.0 SC 4.1.2, level A. **axe impact:** serious.
**Where:** the task view's comment editor, 1 node: a tiptap
`<div contenteditable="true" aria-label="Add your comment, hit '/' for more options…">` with no role.
`aria-label` is not allowed on a `<div>` without a role, and the editor is not exposed as a textbox
(no `textbox` named "Add your comment…" in Playwright's role query; the accessibility tree shows only
the placeholder paragraph). The description editor uses the same markup (CLAUDE.md "Fallback
locators"); axe did not flag it in the scanned state, where the description is saved and read-only.
**User impact:** screen-reader users meet an edit area with no announced name or textbox role.
**Severity:** Medium. Commenting is a core action; the field can still be reached and typed into.

**Reproduce:** `node scripts/repro/f-026.ts` (needs a browser). It opens a task, prints the number of
textboxes named "Add your comment…" (0) and runs axe's `aria-prohibited-attr` rule.

## F-027

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rules:** axe `page-has-heading-one` and `region`, best practices (no WCAG criterion). **axe impact:**
moderate.
**Where:** `/login` and `/register`, 1 node each per page: the page heading ("Login", "Create account")
is an `h2` and there is no `h1`; the side panel `<section class="image">` with the h2 "Welcome Back!"
is outside every landmark.
**User impact:** heading navigation finds no top-level heading, and landmark navigation skips the panel.
**Severity:** Low. Best-practice rules; the forms themselves are labelled and inside `main`.

**Reproduce:** `node scripts/repro/f-027.ts` (needs a browser). It runs both rules on `/login` and
`/register`.

## F-028

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rules:** axe `landmark-banner-is-top-level` and `landmark-contentinfo-is-top-level`, best practices.
**axe impact:** moderate.
**Where:** the List view's Filters dialog: its card `<header class="card-header">` and
`<footer class="card-footer">` become a banner and a contentinfo landmark nested in another
landmark, 1 node each. (The share dialog has the same header and footer, but as a modal `<dialog>`
it is not inside another landmark, so axe does not flag it.)
**User impact:** landmark navigation lists a second "banner" and "contentinfo" that are not the page's.
**Severity:** Low. Best-practice rules; the dialog's controls are named and reachable.

**Reproduce:** `node scripts/repro/f-028.ts` (needs a browser). It opens the Filters dialog over a
List and runs both rules.

## F-029

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Rules:** axe `landmark-one-main` and `region`, best practices. **axe impact:** moderate.
**Where:** the offline screen (h1 "You are offline.", shown when the browser goes offline): the app
replaces everything with content directly in `#app`, with no `main` landmark; 1 node each.
**How it was observed:** offline was forced with `context.setOffline(true)`.
**User impact:** landmark navigation finds nothing; the message is only found by reading the page.
**Severity:** Low. Best-practice rules; the message is a short h1 and paragraph that a screen reader
reads in full.

**Reproduce:** `node scripts/repro/f-029.ts` (needs a browser). It opens a List, goes offline and runs
both rules.

## F-030

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Criterion:** WCAG 2.1 SC 4.1.3 Status Messages, level AA (no axe rule checks this). **axe impact:** none.
**Where:** the List view while its task request is in flight: about 250 ms after the request starts,
the view's container gets `loader-container is-loading` (a CSS spinner). There is no `aria-busy`, no
`progressbar` or `status` role and no text; the app's global `role="status"` region stays empty. When
the tasks arrive nothing is announced either.
**How it was observed:** the request was held with `page.route` before it reached the backend, then
released (no real slow network).
**User impact:** screen-reader users hear an empty task area while it loads and are not told when the
tasks appear; on a slow connection the project seems empty.
**Severity:** Low. The tasks become reachable as soon as they load; it only matters on slow loads.

**Reproduce:** `node scripts/repro/f-030.ts` (needs a browser). It holds the task request, prints the
`aria-busy`, progressbar, status and alert counts and `main`'s accessibility tree, then releases it.

## F-031

**UI accessibility** (the 2.8.0 frontend). Observed 2026-12-07.
**Criterion:** WCAG 2.0 SC 2.4.3 Focus Order, level A (no axe rule checks this). **axe impact:** none.
**Where:** focus after a view change:

- opening a task from the List view with Enter on its link: the task view shows, and nothing has
  focus (`document.activeElement` is `body`), so the next Tab starts from the top of the page;
- the share dialog, opened by keyboard from the header's "Open project settings menu" → "Share": it
  is a native modal `<dialog>` and handles focus well while open (the first control, "Close dialog",
  gets focus; Tab cycles through its 7 controls and, after "Cancel", out to the browser UI, never to
  the page behind). Escape closes it and returns to the List view, but focus goes to "Add a task…"
  (the List's autofocus), **not** back to the menu button that opened it.

**User impact:** keyboard and screen-reader users lose their place after opening a task or closing the
dialog and must find their way back.
**Severity:** Low. Nothing is blocked: focus lands on a usable control (or at the page start), and the
dialog itself traps focus correctly.

**Reproduce:** `node scripts/repro/f-031.ts` (needs a browser). It opens a task with Enter and prints
the focused element, then opens the share dialog from the header menu with the keyboard, presses
Escape and prints the focused element and whether the menu button has focus.

## F-032

**Endpoint:** `GET /api/v2/projects` without `q` (or with a `q` that matches a saved filter's title).
Observed 2026-12-08, 3 of 3 throwaway users.
**Spec says:** "Returns the projects the authenticated user has access to (owned plus shared, with
child projects of accessible parents), paginated." `items` is an array of `Project`, whose `id` is
`{"description":"The unique, numeric id of this project.","format":"int64","readOnly":true,"type":"integer"}`
(no minimum). `PaginatedProject` has `total` and `total_pages` (int64, no description). Saved filters
are not mentioned for this endpoint; the only "pseudo-project" in the spec is in
`SavedFilter.is_favorite`: "If true, the filter shows up in the Favorites pseudo-project alongside
favorite projects."
**Actual:**

- Every new user has a saved filter "My Open Tasks" right after registration and login, with no
  other action. The list returns it as a project entry with id −(filter id + 1): for user 1652 the
  entry has id −1653, and `GET /filters/1652` returns "My Open Tasks".
- `total` and `total_pages` count only the real projects: a fresh user gets 2 items (Inbox and the
  filter) with `total: 1`; after one more project, 3 items with `total: 2`; with a second saved filter
  (`POST /filters`), 4 items with `total: 2`.
- The saved filters are appended to **every** page: with `per_page=1` page 1 is [Inbox, filter],
  page 2 [project, filter], and pages 3 and 4, past `total_pages: 2`, still return [filter].
- A `q` that matches the filter's title returns it too: `q=My Open` → [filter] with `total: 0`.
- No pagination headers are sent (only `Link: </api/v2/schemas/PaginatedProject.json>;
rel="describedBy"`). After deleting the saved filters (`DELETE /filters/{id}`, 204) the list and
  `total` agree.

```http
GET /api/v2/projects
→ 200 {"items":[{"id":5440,"title":"Inbox",…},{"id":5441,"title":"Probe project",…},{"id":-1653,"title":"My Open Tasks",…}],"total":2,"page":1,"per_page":50,"total_pages":1}
```

**Severity:** Medium. A client written from the spec breaks for every user: an `id > 0` (or "id is a
real project") assumption fails, `total` is wrong by the number of saved filters, and a loop that
pages until an empty page never ends, because the filters come back on every page.

Our contract accepts a negative id only for list entries (`ProjectListEntrySchema` in
`src/api/contracts.ts`); every other project response keeps `id > 0`. The existing list tests use a
`q` that matches only the new project, so they never saw the entry.

**Reproduce:** `node scripts/repro/f-032.ts`. It registers a throwaway user, creates one project,
lists projects unfiltered and prints the items, `total`, the saved filter behind the negative id and
the items of a page past `total_pages`. By hand: register and log in, then `GET /api/v2/projects`.

## F-033

**UI behaviour** (the 2.8.0 frontend, not the API). Observed 2026-12-09.
**Endpoints:** `GET /api/v2/projects/{id}/views/{view}/tasks` (the List view's first task load) and
`POST /api/v2/projects/{id}/tasks/bulk` ("Add a task…").
**Spec says:** nothing relevant: both requests are answered correctly (200 with the project's tasks at
that moment, 201 for the create).
**Actual:** "Add a task…" is usable while the List's first task request is still in flight. A task
added in that window is created (201, the text box is cleared) but **never shown**: while the load is
pending the List shows its spinner and not the new task (5 of 5 in a probe that waited 5 s for it), and
when the load's answer arrives, the List renders that answer, which was produced before the create,
e.g. "This project is currently empty." The task stays hidden until a reload or a view switch; the API
has it.

- How it was observed: in the suite, as a 1.7 % flake of `create-task.spec.ts` (5 of 300 runs on 6
  workers, Phase 7.2): in every failing trace the first task request had started before Enter and its
  answer arrived within 13 ms of the create's 201.
- How it was forced: the first task request was sent to the backend at once (`route.fetch()`, so its
  answer is the real one for the empty project), the task was added, and that answer was delivered
  unchanged only after the 201 (`mocks.holdResponse`). 20 of 20 runs: task stored, not listed.
- A request held **before** it reaches the backend and released after the create (`mocks.hold`) does
  not show the problem: its real answer already contains the task.

**User impact:** on a slow connection, a user who types a task right after opening a project sees it
vanish, may add it again and end up with duplicates.
**Severity:** Medium. Nothing is lost on the server, but the UI contradicts it with no error.

The suite avoids the window: `ProjectTasksPage.goto` waits for the List's first task response and for
the list (empty state or a row) to render before returning (Phase 7.3).

**Reproduce:** `node scripts/repro/f-033.ts` (needs a browser). It holds the first task list's real
answer, adds a task, delivers the answer after the 201, then prints whether the task is shown, the
stored titles, and whether a reload shows it.
