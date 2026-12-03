// Wipes all Vikunja data via the testing route. Run: npm run reset
import { env } from '../src/config/env.ts';
import { resetData } from '../src/support/vikunja-admin.ts';

try {
  await resetData(env);
  console.log(`Vikunja data reset (${env.apiV2Url}/test/all).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
