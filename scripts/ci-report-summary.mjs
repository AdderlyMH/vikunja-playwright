// CI only (job `report`): turns the merged JSON report into a short Markdown summary (counts, failed
// tests, flaky tests) and appends it to the job summary file.
//
// node scripts/ci-report-summary.mjs <merged results.json> <summary file, e.g. $GITHUB_STEP_SUMMARY>
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const [resultsPath, summaryPath] = process.argv.slice(2);
if (!resultsPath || !summaryPath) {
  console.error('Usage: node scripts/ci-report-summary.mjs <results.json> <summary file>');
  process.exit(2);
}

/** Every test of the report as `{ title, status }`; title = `[project] file › describe › test`. */
function collect(suite, path, out) {
  const here = suite.title ? [...path, suite.title] : path;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const title = [...here, spec.title].join(' › ').replace(/\s+/g, ' ');
      out.push({ title: `[${test.projectName}] ${title}`, status: test.status });
    }
  }
  for (const child of suite.suites ?? []) collect(child, here, out);
  return out;
}

const lines = ['## Playwright (merged shards)', ''];
if (!existsSync(resultsPath)) {
  lines.push('No merged results: no blob report was downloaded (did every shard fail to start?).');
} else {
  const report = JSON.parse(readFileSync(resultsPath, 'utf8'));
  // No duration: the merged `stats.duration` spans from the first shard's start to the last shard's
  // end, so a slow runner (e.g. a 12-minute apt install) inflates it far beyond the test time.
  const { expected = 0, unexpected = 0, flaky = 0, skipped = 0 } = report.stats ?? {};
  const tests = (report.suites ?? []).flatMap((suite) => collect(suite, [], []));
  lines.push(
    '| Passed | Failed | Flaky | Skipped | Total |',
    '| --- | --- | --- | --- | --- |',
    `| ${expected} | ${unexpected} | ${flaky} | ${skipped} | ${tests.length} |`,
    '',
    'Each shard ran on its own stack. Every test is counted once: there is no `setup` project (the UI users are registered per worker).',
  );
  const section = (heading, status) => {
    const matching = tests.filter((test) => test.status === status);
    if (matching.length === 0) return;
    lines.push('', `### ${heading} (${matching.length})`, '');
    for (const test of matching) lines.push(`- ${test.title}`);
  };
  section('Failed', 'unexpected');
  // failOnFlakyTests is on in CI, so a flaky test also fails its shard.
  section('Flaky (passed on retry; fails the run)', 'flaky');
  const errors = report.errors ?? [];
  if (errors.length > 0) {
    lines.push('', `### Errors outside tests (${errors.length})`, '');
    for (const error of errors) {
      lines.push(`- ${String(error.message ?? '').split('\n')[0]}`);
    }
  }
}

appendFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf8');
console.log(lines.join('\n'));
