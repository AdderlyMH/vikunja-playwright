# Kanban

## Application Overview

Kanban view of a project (fourth view link, /projects/{id}/{viewId}). Seed file: tests/seed.spec.ts. Page objects: ProjectTasksPage.openView('Kanban'), KanbanBoard (bucket, cards, card, moveCard). Notes: verified live. A new project has the buckets To-Do, Doing and Done. KanbanBoard.moveCard (dragTo) works: dragging 'Review the pull request' from To-Do into Doing persisted after a reload. A task completed through the UI is moved into the Done bucket automatically and its card shows a 'Done' badge. Dragging into Done to mark a task done was not tried.

## Test Scenarios

### 1. Kanban @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Move a card between buckets

**File:** `tests/ui/kanban/move-card.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project with two tasks (they land in To-Do).
2. [UI] ProjectTasksPage.goto(projectId), then ProjectTasksPage.openView('Kanban').
3. [UI] KanbanBoard.moveCard('Review the pull request <suffix>', 'Doing').
4. [UI] Reload the page. - expect: KanbanBoard.cards('Doing') contains exactly the moved card, and KanbanBoard.cards('To-Do') contains only the other task.

#### 1.2. Completed task shows in the Done bucket

**File:** `tests/ui/kanban/done-bucket.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project and a task.
2. [UI] TaskDetail.goto(taskId), click TaskDetail.markDone.
3. [UI] Open the project, then the Kanban view. - expect: KanbanBoard.cards('Done') contains the task and KanbanBoard.cards('To-Do') does not.
