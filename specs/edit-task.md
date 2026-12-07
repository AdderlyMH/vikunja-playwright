# Edit task

## Application Overview

Editing a task on the task detail page (/tasks/{id}). Seed file: tests/seed.spec.ts. Page objects: TaskDetail (goto, rename, setDescription, choosePriority, chooseDueDate). Notes: verified live. The title is an h1 named 'Title' (rename updates the document title too). Priority is stored as a number (High = 3). After a reload the due date is shown as relative text ('in 11 days'), so assert the exact date through ownerApi (the date part of due_date, 2027-02-15; the picker keeps its default time) not through the visible text. TaskSchema (src/api/contracts.ts) carries `priority` and `due_date` since 2026-12-06, so `ownerApi.tasks.read(id).data()` returns both; an unset due_date is `0001-01-01T00:00:00Z` (docs/findings.md F-008). Locale en-US and UTC are pinned.

## Test Scenarios

### 1. Edit task @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Edit title and description

**File:** `tests/ui/tasks/edit-title-description.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and a task 'Draft the changelog <suffix>'.
2. [UI] TaskDetail.goto(taskId).
3. [UI] TaskDetail.rename('Draft the changelog v2 <suffix>').
4. [UI] TaskDetail.setDescription('Rollback plan is ready') (type into the editor, click Save).
5. [UI] Reload the page. - expect: The Title heading shows the new title and the description editor shows 'Rollback plan is ready'.

#### 1.2. Set priority and due date

**File:** `tests/ui/tasks/edit-priority-due-date.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and a task with no priority and no due date.
2. [UI] TaskDetail.goto(taskId).
3. [UI] TaskDetail.choosePriority('High') (clicks 'Set Priority' first if the combobox is hidden).
4. [UI] TaskDetail.chooseDueDate(new Date('2027-02-15T00:00:00Z')): opens the Due Date dialog, picks month, types the Year and presses Enter, clicks 'February 15, 2027', clicks Confirm.
5. [UI] Reload the page. - expect: The Priority combobox shows High, the 'Remove due date' button is visible, and ownerApi returns the task with priority 3 and a due_date whose date part is 2027-02-15 (compare `due_date.slice(0, 10)`, not the time).

#### 1.3. Replace an existing description

**File:** `tests/ui/tasks/edit-title-description.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and a task with buildTask's default description ('Created by the API suite').
2. [UI] TaskDetail.goto(taskId). - expect: The description editor shows the seeded description. It is read-only (`contenteditable="false"`) with an 'Edit' button below it (verified live 2026-12-06).
3. [UI] TaskDetail.setDescription('Rollback plan is updated') (clicks 'Edit' because the editor is read-only, types, clicks Save, waits for `PATCH /api/v2/tasks/{id}`). - expect: ownerApi returns a description containing the new text.
4. [UI] Reload the page. - expect: The description editor shows exactly 'Rollback plan is updated'.
