// CI only: generate throwaway secrets, mask them, and expose them to compose and later steps.
// No GitHub secrets are used. Every run gets fresh values.
import { randomBytes } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';

const githubEnv = process.env.GITHUB_ENV;
if (!githubEnv) {
  console.error('GITHUB_ENV is not set. This script is meant for GitHub Actions only.');
  process.exit(1);
}

const values = {
  VIKUNJA_SERVICE_SECRET: randomBytes(32).toString('hex'),
  VIKUNJA_TESTING_TOKEN: randomBytes(32).toString('hex'),
  VIKUNJA_DB_PASSWORD: randomBytes(32).toString('hex'),
};

// Mask first, before anything else could print the values.
for (const value of Object.values(values)) {
  process.stdout.write(`::add-mask::${value}\n`);
}

const lines = [
  'BASE_URL=http://localhost:3456',
  'VIKUNJA_PORT=3456',
  ...Object.entries(values).map(([key, value]) => `${key}=${value}`),
];

writeFileSync('.env', `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
appendFileSync(githubEnv, `${lines.join('\n')}\n`, 'utf8');
console.log('Wrote .env and GITHUB_ENV with masked, randomly generated secrets.');
