# Complete task

## Application Overview

Marking a task done. Seed file: tests/seed.spec.ts. Page objects: ProjectTasksPage (toggleDone, doneCheckbox) and TaskDetail (markDone, markUndone). Notes: verified live 2026-12-04. The List view does NOT remove a task the moment it is ticked: the row stays visible with its checkbox checked (still there after 12 s) until the list is reloaded or the view is switched and back; then the task is hidden by the view filter done = false. So assert disappearance only after a reload. Done-ness is visible on the task detail ('Mark as undone' button, 'Done' label) and in the Table view 'Done' column.

## Test Scenarios

### 1. Complete task @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Complete a task from the task detail

**File:** `tests/ui/tasks/complete-from-detail.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and a task 'Review the pull request <suffix>'.
2. [UI] TaskDetail.goto(taskId) and click TaskDetail.markDone.
3. [UI] Reload the page. - expect: TaskDetail.markUndone ('Mark as undone') is visible and TaskDetail.markDone is not, and ownerApi reports done = true for the task.

#### 1.2. Complete a task from the List view

**File:** `tests/ui/tasks/complete-from-list.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project with two tasks.
2. [UI] ProjectTasksPage.goto(projectId), then ProjectTasksPage.toggleDone(title) for the first task (clicks the label parent of the sr-only checkbox).
3. [UI] Reload the page (the row stays visible with the checkbox checked until then). - expect: The completed task link is no longer in the List while the other task remains (and ownerApi reports done = true for it).
