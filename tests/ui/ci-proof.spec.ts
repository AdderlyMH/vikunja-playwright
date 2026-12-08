import { expect, test } from '../../src/fixtures/index.ts';
import { LoginPage } from '../../src/ui/index.ts';

// Throwaway proof for the sharded CI pipeline (branch ci-proof-broken-test, never merged): one test
// that always fails and one that fails only on its first attempt, so the merged report, the job
// summary, the traces (`on-first-retry`) and failOnFlakyTests can be checked on a real run.
test.describe('CI proof (deliberately broken, never merge)', { tag: '@ui' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('Always fails: the login page title is "Not Vikunja"', async ({ page }) => {
    const loginPage = new LoginPage(page);

    // 1. [UI] Open the login page.
    await loginPage.goto();
    await expect(loginPage.submit).toBeVisible();

    // 2. [UI] Assert a title the page never has (deliberate failure, readable in the diff).
    await expect(page).toHaveTitle('Not Vikunja');
  });

  test('Flaky: fails on the first attempt, passes on the retry', async ({ page }, testInfo) => {
    const loginPage = new LoginPage(page);

    // 1. [UI] Open the login page.
    await loginPage.goto();
    await expect(loginPage.submit).toBeVisible();

    // 2. Fail the first attempt only, so the test passes on retry and counts as flaky.
    expect(
      testInfo.retry,
      'CI proof: the first attempt fails on purpose; the retry passes (failOnFlakyTests must fail the run)',
    ).toBeGreaterThan(0);

    // 3. [UI] On the retry the login form is shown.
    await expect(loginPage.heading).toBeVisible();
  });
});
