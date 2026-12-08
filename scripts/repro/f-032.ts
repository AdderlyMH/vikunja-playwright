// F-032: unfiltered GET /api/v2/projects also returns every saved filter as a pseudo-project with a
// negative id (−(filter id + 1)). `total`/`total_pages` count only the real projects, and the saved
// filters are appended to every page, also to pages past `total_pages`. Every new user has one
// saved filter, "My Open Tasks", right after registration.
import { call, createId, get, newUser, result, unique } from './lib.ts';

interface Entry {
  id: number;
  title: string;
}

function entries(body: unknown): Entry[] {
  const items = get(body, 'items');
  if (!Array.isArray(items)) return [];
  return items.map((item: unknown) => ({
    id: Number(get(item, 'id')),
    title: String(get(item, 'title')),
  }));
}

const user = await newUser();
await createId('/projects', user.token, { title: unique('project') });

const list = await call('GET', '/projects', { token: user.token });
const items = entries(list.body);
const total = Number(get(list.body, 'total'));
const totalPages = Number(get(list.body, 'total_pages'));
const pseudo = items.filter((item) => item.id < 0);
console.log(`\nitems ${String(items.length)}: ${JSON.stringify(items)}`);
console.log(`total ${String(total)}, total_pages ${String(totalPages)}`);

const savedFilter = pseudo[0];
if (savedFilter !== undefined) {
  const filterId = -savedFilter.id - 1;
  const filter = await call('GET', `/filters/${String(filterId)}`, {
    token: user.token,
    quiet: true,
  });
  console.log(
    `project id ${String(savedFilter.id)} is saved filter ${String(filterId)}: GET /filters/${String(filterId)} → ${String(filter.status)} "${String(get(filter.body, 'title'))}"`,
  );
}

const beyond = totalPages + 3;
const past = await call('GET', `/projects?per_page=1&page=${String(beyond)}`, {
  token: user.token,
  quiet: true,
});
const pastItems = entries(past.body);
console.log(
  `per_page=1, page ${String(beyond)} (past total_pages ${String(Number(get(past.body, 'total_pages')))}): ${JSON.stringify(pastItems)}`,
);

result(
  'F-032',
  savedFilter?.title === 'My Open Tasks' &&
    total === items.length - pseudo.length &&
    pastItems.some((item) => item.id < 0),
  `${String(items.length)} items, total ${String(total)}; "${savedFilter?.title ?? '-'}" id ${String(savedFilter?.id)}; filter still on page ${String(beyond)}`,
);
