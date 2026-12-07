# Filter tasks

## Application Overview

Filtering with Vikunja filter syntax. Seed file: tests/seed.spec.ts. Page object: ProjectTasksPage.filter(query) (Filters button, 'Filter query' textbox, 'Show results'). Notes: verified live. The List view has its own view filter 'done = false' and the dialog says it is combined with the typed query, so on List `done = true` returns nothing. Use the Table view (no view filter, shows done tasks with a 'Done' cell) to filter on done = true or priority. The applied query is put in the URL (?filter=...). The view links in the header keep the last filter in their href, which can carry a filter into another view.

## Test Scenarios

### 1. Filter tasks @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Filter by priority in the Table view

**File:** `tests/ui/filters/filter-priority.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and three tasks with `buildTask({ priority })`: priority 1, priority 3 and priority 5 (unique titles; TaskSchema returns `priority` since 2026-12-06).
2. [UI] ProjectTasksPage.goto(projectId), ProjectTasksPage.openView('Table').
3. [UI] ProjectTasksPage.filter('priority >= 3'). - expect: The Table shows exactly the priority 3 and priority 5 tasks (two rows) and not the priority 1 task.

#### 1.2. Filter completed tasks

**File:** `tests/ui/filters/filter-done.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project with one open task and one task marked done.
2. [UI] ProjectTasksPage.goto(projectId), ProjectTasksPage.openView('Table').
3. [UI] ProjectTasksPage.filter('done = true'). - expect: The Table shows only the done task.
