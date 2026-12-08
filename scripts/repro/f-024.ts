// F-024 (UI accessibility, needs a browser): in the List view, a task's due date is a <time> with
// aria-expanded="false" inside the "Due in …" button. aria-expanded is not allowed on <time>
// (axe aria-allowed-attr, WCAG 4.1.2).
import { nodesOf, runAxeRepro, seedThreeTasks } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-024',
  rules: ['aria-allowed-attr'],
  loggedIn: true,
  states: [
    {
      name: 'List view, 3 tasks, 1 with a due date',
      open: async (page, user) => {
        const { projectId, last } = await seedThreeTasks(user?.token ?? '');
        await page.goto(`/projects/${String(projectId)}`);
        await page.getByRole('main').getByRole('link', { name: last, exact: true }).waitFor();
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'aria-allowed-attr', '<time').length === 1 &&
    nodesOf(violations, 'aria-allowed-attr', 'aria-expanded').length === 1,
  detail: '<time aria-expanded="false"> for the one task with a due date',
});
