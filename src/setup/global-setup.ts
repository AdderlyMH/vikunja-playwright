import { env } from '../config/env.ts';
import { resetData, waitForVikunja } from '../support/vikunja-admin.ts';

/**
 * The ONLY place where data is reset during a test run.
 * Do not reset per test or in fixtures, because workers share one Vikunja instance.
 */
export default async function globalSetup(): Promise<void> {
  await waitForVikunja(env);
  await resetData(env);
}
