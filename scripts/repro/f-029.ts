// F-029 (UI accessibility, needs a browser): the offline screen ("You are offline.") replaces the
// whole app with content outside any landmark and no main landmark (axe landmark-one-main and
// region, best practices). Offline is forced with context.setOffline(true).
import { nodesOf, runAxeRepro, seedThreeTasks } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-029',
  rules: ['landmark-one-main', 'region'],
  loggedIn: true,
  states: [
    {
      name: 'offline screen (over the List view)',
      open: async (page, user) => {
        const { projectId, last } = await seedThreeTasks(user?.token ?? '');
        await page.goto(`/projects/${String(projectId)}`);
        await page.getByRole('main').getByRole('link', { name: last, exact: true }).waitFor();
        await page.context().setOffline(true);
        await page.getByRole('heading', { name: 'You are offline.', level: 1 }).waitFor();
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'landmark-one-main').length === 1 &&
    nodesOf(violations, 'region').length === 1,
  detail: 'no main landmark and content outside landmarks while offline',
});
