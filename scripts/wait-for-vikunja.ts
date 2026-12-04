// Blocks until Vikunja answers. Used by npm run stack:up and CI.
import { env } from '../src/config/env.ts';
import { DB_CONTAINER, VIKUNJA_CONTAINER, waitForVikunja } from '../src/support/vikunja-admin.ts';

const timeoutArg = process.argv[2];
const timeoutMs = timeoutArg === undefined ? 90_000 : Number(timeoutArg);

try {
  const url = await waitForVikunja(env, timeoutMs, {
    containers: [VIKUNJA_CONTAINER, DB_CONTAINER],
  });
  console.log(`Vikunja is ready (${url}).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
