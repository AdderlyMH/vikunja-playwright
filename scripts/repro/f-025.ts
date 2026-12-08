// F-025 (UI accessibility, needs a browser): the List view's tasks are <div>s directly inside
// <ul class="tasks">, with no <li> (axe list, WCAG 1.3.1). Screen readers announce a list without
// items.
import { nodesOf, runAxeRepro, seedThreeTasks } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-025',
  rules: ['list'],
  loggedIn: true,
  states: [
    {
      name: 'List view, 3 tasks',
      open: async (page, user) => {
        const { projectId, last } = await seedThreeTasks(user?.token ?? '');
        await page.goto(`/projects/${String(projectId)}`);
        await page.getByRole('main').getByRole('link', { name: last, exact: true }).waitFor();
        const items = await page.getByRole('main').getByRole('list').getByRole('listitem').count();
        console.log(`listitems inside the task list: ${String(items)}`);
      },
    },
  ],
  reproduced: (violations) => nodesOf(violations, 'list', 'class="tasks"').length === 1,
  detail: 'ul.tasks has <div> children and no <li>',
});
