# Share project

## Application Overview

Sharing a project with the member user. Seed file: tests/seed.spec.ts. Page object: ShareDialog (src/ui/components/share-dialog.ts: goto, shareWithUser, sharedUser, permission, setPermission). Path in the UI: banner 'Open project settings menu' button, then the 'Share' link (/projects/{id}/settings/share), dialog 'Share this project'. The user search reacts to key events only (ShareDialog types with pressSequentially); the result is an option '<username> Click or press enter to select' in a listbox. A new share is 'Read only' (combobox 'Permission for <username>': Read only, Read & write, Admin). API seeding of a share: `ownerApi.projectUsers.share(projectId, { username })` (POST /projects/{project}/users, read only by default). Notes: verified live 2026-12-04, owner and member sides.

## Test Scenarios

### 1. Share project @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Share a project with the member

**File:** `tests/ui/share/share-with-user.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project; take the member username from uiUsers.
2. [UI] ShareDialog.goto(projectId).
3. [UI] ShareDialog.shareWithUser(member username). - expect: ShareDialog.sharedUser(member) is visible with ShareDialog.permission(member) showing 'Read only', and the 'Not shared with any users yet.' text is gone.

#### 1.2. Member gets read-only access

**File:** `tests/ui/share/member-read-only.spec.ts`

**Steps:**

1. [API seed] With ownerApi, create a project with two tasks and share it with the member through `ownerApi.projectUsers.share(projectId, { username })` (read only).
2. [UI] With memberPage, open /projects/{id} (ProjectTasksPage on memberPage). - expect: The project link is in the sidebar ('Projects' navigation), both seeded tasks are visible, there is no 'Add a task…' textbox, and the tasks' done checkboxes are disabled.
