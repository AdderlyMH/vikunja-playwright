// F-023 (UI accessibility, needs a browser): the icon button next to "Add a task…" ("Use magic
// prefixes to define due dates, assignees and other task properties.") is 16 x 16 px, below the
// WCAG 2.2 2.5.8 minimum of 24 x 24 px (axe target-size).
import { createId, unique } from './lib.ts';
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-023',
  rules: ['target-size'],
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
    nodesOf(violations, 'target-size', 'quick-add-magic-trigger-btn').length === 1,
  detail: 'the magic-prefix help button is 16 x 16 px',
});
