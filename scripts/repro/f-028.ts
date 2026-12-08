// F-028 (UI accessibility, needs a browser): the List view's Filters dialog uses <header> and
// <footer> for its card header and footer. Inside the page they become a banner and a contentinfo
// landmark nested in another landmark (axe landmark-banner-is-top-level and
// landmark-contentinfo-is-top-level, best practices).
import { nodesOf, runAxeRepro, seedThreeTasks } from './lib-browser.ts';

await runAxeRepro({
  id: 'F-028',
  rules: ['landmark-banner-is-top-level', 'landmark-contentinfo-is-top-level'],
  loggedIn: true,
  states: [
    {
      name: 'List view with the Filters dialog open',
      open: async (page, user) => {
        const { projectId, last } = await seedThreeTasks(user?.token ?? '');
        await page.goto(`/projects/${String(projectId)}`);
        const main = page.getByRole('main');
        await main.getByRole('link', { name: last, exact: true }).waitFor();
        await main.getByRole('button', { name: 'Filters', exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Filters' })
          .getByRole('textbox', { name: 'Filter query' })
          .waitFor();
      },
    },
  ],
  reproduced: (violations) =>
    nodesOf(violations, 'landmark-banner-is-top-level', 'card-header').length === 1 &&
    nodesOf(violations, 'landmark-contentinfo-is-top-level', 'card-footer').length === 1,
  detail: 'the dialog card header and footer are nested banner/contentinfo landmarks',
});
