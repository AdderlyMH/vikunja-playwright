// F-022 (UI accessibility, needs a browser): the "Show the password" toggle on the login and
// register pages is 20 x 24 px, below the WCAG 2.2 2.5.8 minimum of 24 x 24 px (axe target-size).
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-022',
  rules: ['target-size'],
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
    nodesOf(violations, 'target-size', 'password-field-type-toggle').length === 1,
  detail: '"Show the password" is 20 x 24 px on /login and /register',
});
