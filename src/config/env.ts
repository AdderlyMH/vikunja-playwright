/**
 * The single source of configuration for tests, the Playwright config and scripts.
 * Everything else imports `env` from here. Reading `process.env` elsewhere is a lint error.
 */
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv({ quiet: true });

const booleanFlag = z
  .string()
  .optional()
  .transform((value) => value !== undefined && value !== '' && value !== '0' && value !== 'false');

const EnvSchema = z.object({
  BASE_URL: z.url().default('http://localhost:3456'),
  VIKUNJA_TESTING_TOKEN: z
    .string()
    .min(32, 'must be at least 32 characters (it guards the DB-wipe routes)')
    .refine((value) => !value.startsWith('replace-me'), 'still holds the .env.example placeholder'),
  CI: booleanFlag,
  /** Set only by scripts/visual-docker.mjs inside the pinned Playwright image. */
  VISUAL_IN_DOCKER: booleanFlag,
});

function parseEnv() {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    console.error(
      `Invalid environment configuration (see .env.example):\n${z.prettifyError(result.error)}`,
    );
    process.exit(1);
  }
  const baseUrl = result.data.BASE_URL.replace(/\/+$/, '');
  return Object.freeze({
    baseUrl,
    apiV1Url: `${baseUrl}/api/v1`,
    apiV2Url: `${baseUrl}/api/v2`,
    /** apiV2Url with a trailing slash, for Playwright's baseURL (relative paths keep the /api/v2 prefix). */
    apiV2BaseUrl: `${baseUrl}/api/v2/`,
    testingToken: result.data.VIKUNJA_TESTING_TOKEN,
    isCI: result.data.CI,
    /** True only inside the visual-test container (scripts/visual-docker.mjs). */
    visualInDocker: result.data.VISUAL_IN_DOCKER,
  });
}

export const env = parseEnv();
export type Env = typeof env;
