import { buildProject } from '../../../src/data/builders.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { ShareDialog } from '../../../src/ui/index.ts';

test.describe('Share project', { tag: '@ui' }, () => {
  test('Share a project with the member', async ({ page, ownerApi, uiUsers }) => {
    // 1. [API seed] With ownerApi, create a project; take the member username from uiUsers.
    const project = (await ownerApi.projects.create(buildProject())).data();
    const memberUsername = uiUsers.member.username;
    const shareDialog = new ShareDialog(page);

    // 2. [UI] ShareDialog.goto(projectId).
    await shareDialog.goto(project.id);
    await expect(shareDialog.noUsersMessage).toBeVisible();

    // 3. [UI] ShareDialog.shareWithUser(member username).
    await shareDialog.shareWithUser(memberUsername);
    await expect(shareDialog.sharedUser(memberUsername)).toBeVisible();
    // The permission select's option values are numeric: '0' is "Read only".
    await expect(shareDialog.permission(memberUsername)).toHaveValue('0');
    await expect(shareDialog.noUsersMessage).toBeHidden();
  });
});
