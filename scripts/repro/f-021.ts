// F-021 (UI accessibility, needs a browser): in the sidebar, the active project's title (#126cfd on
// #f3f4f6, 4.15:1) and "Powered by Vikunja" (#d1d5db on #f3f4f6, 1.33:1) fail WCAG 1.4.3 contrast.
// axe reports them only when it can determine the background: on a page that scrolls (e.g. a List
// with 4 or more tasks, the Table view) it lists them as "needs review" instead.
import { createId, unique } from './lib.ts';
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-021',
  rules: ['color-contrast'],
  loggedIn: true,
  states: [
    {
      name: 'empty project (List view)',
      open: async (page, user) => {
        const projectId = await createId('/projects', user?.token ?? '', {
          title: unique('project'),
        });
        await page.goto(`/projects/${String(projectId)}`);
        await page.getByRole('main').getByText('This project is currently empty.').waitFor();
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'color-contrast', 'project-menu-title').length === 1 &&
    nodesOf(violations, 'color-contrast', 'menu-bottom-link').length === 1,
  detail: 'active project title 4.15:1 and "Powered by Vikunja" 1.33:1, expected 4.5:1',
});
