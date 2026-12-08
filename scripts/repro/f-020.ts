// F-020 (UI accessibility, needs a browser): in the task view, secondary text fails WCAG 1.4.3
// contrast: the task index "#n", the field labels "Priority" and "Due Date" (2.3:1), the
// description's "Edit" (4.39:1) and "Delete" (3.14:1), all on the grey #f3f4f6 background.
import { createId, unique } from './lib.ts';
import { nodesOf, runAxeRepro } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-020',
  rules: ['color-contrast'],
  loggedIn: true,
  states: [
    {
      name: 'task detail with description, priority and due date',
      open: async (page, user) => {
        const token = user?.token ?? '';
        const projectId = await createId('/projects', token, { title: unique('project') });
        const taskId = await createId(`/projects/${String(projectId)}/tasks`, token, {
          title: unique('Prepare the talk'),
          description: '<p>Bring the slides.</p>',
          priority: 3,
          due_date: '2027-02-15T12:00:00Z',
        });
        await page.goto(`/tasks/${String(taskId)}`);
        await page.getByRole('main').getByText('Bring the slides.').waitFor();
        await page.getByRole('main').getByRole('combobox', { name: 'Priority' }).waitFor();
        await page.waitForFunction(() =>
          document.getAnimations().every((a) => a.playState !== 'running'),
        );
      },
    },
  ],
  reproduced: (violations) =>
    ['task-id', 'detail-title', 'done-edit', 'Delete'].every(
      (fragment) => nodesOf(violations, 'color-contrast', fragment).length > 0,
    ),
  detail:
    'task index, Priority/Due Date labels, "Edit" and "Delete" below 4.5:1 (3:1 for the large index)',
});
