// F-027 (UI accessibility, needs a browser): the login and register pages have no level-one
// heading ("Login" / "Create account" are h2; axe page-has-heading-one), and the side image's
// "Welcome Back!" section is outside every landmark (axe region). Both are axe best practices.
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-027',
  rules: ['page-has-heading-one', 'region'],
  loggedIn: false,
  states: [
    {
      name: '/login',
      open: async (page) => {
        await page.goto('/login');
        await page.getByRole('button', { name: 'Login', exact: true }).waitFor();
      },
    },
    {
      name: '/register',
      open: async (page) => {
        await page.goto('/register');
        await page.getByRole('button', { name: 'Create account', exact: true }).waitFor();
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'page-has-heading-one').length === 1 &&
    nodesOf(violations, 'region', 'Welcome Back!').length === 1,
  detail: 'no h1, and the "Welcome Back!" section outside landmarks, on both pages',
});
