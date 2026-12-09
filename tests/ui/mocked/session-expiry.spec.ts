import { buildProject, buildTask } from '../../../src/data/builders.ts';
import { uniqueName } from '../../../src/data/unique.ts';
import { expect, expectSteady, test } from '../../../src/fixtures/index.ts';
import {
  API_ROUTES,
  LoginPage,
  ProjectTasksPage,
  REFRESH_REJECTED,
  tokenResponse,
} from '../../../src/ui/index.ts';

// Known unknown 12. Forced conditions: the JWT in localStorage is an unsigned token with a past `exp`
// (expiredJwt()), which the frontend only decodes; the refresh answer is mocked (a real 200 body with
// the user's valid JWT, or the real 401 for a spent cookie). The refresh is mocked rather than real
// because POST /user/token/refresh has its own per-IP rate limit (60, 2026-12-07) that a parallel run
// exhausts. Each test uses its own registered user and context, never the shared owner state.
test.describe('Session expiry', { tag: ['@ui', '@mocked'] }, () => {
  test('Expired JWT with a successful refresh stays logged in', async ({ isolatedSession }) => {
    // 1. [API seed] Register a user (own context, expired JWT) and give them a project with a task.
    const session = await isolatedSession({ jwt: 'expired' });
    const project = (await session.api.projects.create(buildProject())).data();
    const title = `Renew the domain ${uniqueName('t')}`;
    (await session.api.tasks.create(project.id, buildTask({ title }))).data();
    const tasksPage = new ProjectTasksPage(session.page);
    const login = new LoginPage(session.page);

    // 2. [UI] Open the project while the refresh answers 200 with a valid JWT: the app refreshes
    //    first and stays on the project.
    const refresh = await session.mocks.answerWith(
      API_ROUTES.tokenRefresh,
      tokenResponse(session.token),
    );
    await tasksPage.goto(project.id);
    await expect(tasksPage.task(title)).toBeVisible();
    await expect(login.userMenu(session.username)).toBeVisible();
    await expect(session.page).toHaveURL(new RegExp(`/projects/${String(project.id)}/\\d+$`));
    // One or two refresh calls on load, as with a valid JWT (timing-dependent, 2026-12-07).
    await expectSteady(() => Promise.resolve([1, 2].includes(refresh.calls())), true);
  });

  test('Expired JWT with a rejected refresh ends on the login page', async ({
    isolatedSession,
  }) => {
    // 1. [API seed] Register a user (own context, expired JWT) and give them a project.
    const session = await isolatedSession({ jwt: 'expired' });
    const project = (await session.api.projects.create(buildProject())).data();
    const tasksPage = new ProjectTasksPage(session.page);
    const login = new LoginPage(session.page);

    // 2. [UI] Open the project while the refresh is rejected (401, code 16002): the app goes to
    //    /login.
    const refresh = await session.mocks.failWith(API_ROUTES.tokenRefresh, REFRESH_REJECTED);
    await tasksPage.goto(project.id, { waitForList: false });
    await expect(session.page).toHaveURL(/\/login$/);
    await expect(login.heading).toBeVisible();
    // One or two refresh calls on load, as with a valid JWT (timing-dependent, 2026-12-07).
    await expectSteady(() => Promise.resolve([1, 2].includes(refresh.calls())), true);
  });
});
