// F-026 (UI accessibility, needs a browser): the task view's comment editor is a tiptap
// <div contenteditable aria-label="Add your comment, …"> without a role. aria-label is not allowed
// on a <div> without a role (axe aria-prohibited-attr, WCAG 4.1.2), and the editor is not exposed
// as a textbox: Playwright's role query finds no textbox with that name.
import { createId, unique } from './lib.ts';
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-026',
  rules: ['aria-prohibited-attr'],
  loggedIn: true,
  states: [
    {
      name: 'task detail',
      open: async (page, user) => {
        const token = user?.token ?? '';
        const projectId = await createId('/projects', token, { title: unique('project') });
        const taskId = await createId(`/projects/${String(projectId)}/tasks`, token, {
          title: unique('Prepare the talk'),
          description: '<p>Bring the slides.</p>',
        });
        await page.goto(`/tasks/${String(taskId)}`);
        await page.getByRole('main').getByText('Bring the slides.').waitFor();
        const textboxes = await page.getByRole('textbox', { name: /^Add your comment/ }).count();
        console.log(`textbox role named "Add your comment…": ${String(textboxes)}`);
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'aria-prohibited-attr', 'Add your comment').length === 1,
  detail: 'comment editor <div contenteditable aria-label> has no role',
});
