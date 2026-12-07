# Create task

## Application Overview

Creating a task from the List view. Seed file: tests/seed.spec.ts. Page object: ProjectTasksPage. Notes: verified live. The Add button is disabled while the input is empty; after Enter the input clears and the new task is inserted at the top of the list.

## Test Scenarios

### 1. Create task @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Create a task from the List view

**File:** `tests/ui/tasks/create-task.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project (unique name via builders) so the List starts empty.
2. [UI] ProjectTasksPage.goto(projectId).
3. [UI] ProjectTasksPage.addTask('Ship the hotfix <unique suffix>'). - expect: The task link with that exact name appears in the List (ProjectTasksPage.task) and the 'Add a task…' textbox is empty. Optionally confirm one task with that title via ownerApi.

#### 1.2. Add button is disabled with an empty title

**File:** `tests/ui/tasks/create-task-empty.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create an empty project.
2. [UI] ProjectTasksPage.goto(projectId) and leave the 'Add a task…' textbox empty.
3. [UI] Check that ProjectTasksPage.addTaskButton is disabled while the textbox is empty.
4. [UI] Press Enter in the empty textbox. - expect: No task link appears in the List, and ownerApi lists zero tasks in the project.
