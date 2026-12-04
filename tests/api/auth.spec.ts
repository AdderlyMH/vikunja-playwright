import { buildUserCredentials } from '../../src/data/builders.ts';
import { randomPassword } from '../../src/data/unique.ts';
import { expect, finding, test } from '../../src/fixtures/index.ts';

test.describe('Auth', { tag: '@api' }, () => {
  test('registers a new user', async ({ register }) => {
    const credentials = buildUserCredentials();

    const response = await register(credentials);

    const user = response.data();
    expect(user.username).toBe(credentials.username);
    expect(user.id).toBeGreaterThan(0);
    expect(response.body).not.toHaveProperty('password');
  });

  test('logs in and the token identifies the user', async ({ anonApi, clientFor, register }) => {
    const credentials = buildUserCredentials();

    const registered = await test.step('register', async () =>
      (await register(credentials)).data());

    const { token } = await test.step('log in', async () =>
      (
        await anonApi.auth.login({ username: credentials.username, password: credentials.password })
      ).data());

    await test.step('GET /user with the token returns the same user', async () => {
      const api = await clientFor(token);
      const me = (await api.auth.currentUser()).data();
      expect(me.id).toBe(registered.id);
      expect(me.username).toBe(credentials.username);
      expect(me.is_local_user).toBe(true);
    });
  });

  test(
    'rejects a wrong password with 403',
    { annotation: finding('F-002') },
    async ({ anonApi, userA }) => {
      const response = await anonApi.auth.login({
        username: userA.credentials.username,
        password: randomPassword(),
      });

      expect(response.status).toBe(403);
      const problem = response.problem();
      expect(problem.code).toBe(1011);
      expect(problem.detail).toBe('Wrong username or password.');
    },
  );

  test(
    'rejects unauthenticated requests to protected routes with 401',
    { annotation: finding('F-001') },
    async ({ anonApi }) => {
      for (const call of [() => anonApi.projects.list(), () => anonApi.auth.currentUser()]) {
        const response = await call();
        expect(response.status).toBe(401);
        expect(response.contentType).toContain('application/json');
        expect(response.legacyError().code).toBe(11);
      }
    },
  );
});
