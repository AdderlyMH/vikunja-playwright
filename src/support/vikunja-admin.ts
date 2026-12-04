/**
 * Stack-level helpers: wait for Vikunja and wipe its data.
 * Plain fetch and node:child_process (no Playwright dependency) so scripts and global setup share it.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Env } from '../config/env.ts';

const execFileAsync = promisify(execFile);

/** Compose's container name for the `vikunja` service in project `vikunja-e2e`. */
export const VIKUNJA_CONTAINER = 'vikunja-e2e-vikunja-1';
/** Compose's container name for the PostgreSQL `db` service. */
export const DB_CONTAINER = 'vikunja-e2e-db-1';

export class VikunjaAdminError extends Error {
  override name = 'VikunjaAdminError';
}

/**
 * Truncates every Vikunja table through DELETE /api/v2/test/all.
 * The route exists only when VIKUNJA_SERVICE_TESTINGTOKEN is set, and it compares the raw
 * Authorization header (no "Bearer" prefix) with that token.
 *
 * Call it ONLY from global setup. Parallel workers share one instance.
 */
export async function resetData(env: Env): Promise<void> {
  const url = `${env.apiV2Url}/test/all`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: env.testingToken },
    });
  } catch (error) {
    throw new VikunjaAdminError(`Cannot reach ${url}. Is the stack up? (npm run stack:up)`, {
      cause: error,
    });
  }

  if (response.status === 200) return;
  if (response.status === 403) {
    throw new VikunjaAdminError(
      `Reset refused (403). VIKUNJA_TESTING_TOKEN in .env does not match the container. ` +
        `Recreate it after changing .env: docker compose up -d --force-recreate`,
    );
  }
  if (response.status === 404 || response.status === 405) {
    throw new VikunjaAdminError(
      `Reset route missing (${String(response.status)}). The container was started without ` +
        `VIKUNJA_SERVICE_TESTINGTOKEN, or this Vikunja version no longer serves /api/v2/test/all.`,
    );
  }
  const body = await response.text();
  throw new VikunjaAdminError(`Reset failed: HTTP ${String(response.status)} ${body}`);
}

export interface WaitOptions {
  /** Containers to watch for crash loops or a failing healthcheck. Omit to use only the HTTP wait. */
  containers?: readonly string[];
}

type ContainerState =
  { kind: 'unavailable' } | { kind: 'ok' } | { kind: 'failed'; summary: string };

const INSPECT_FORMAT =
  '{{.State.Status}} {{.State.Restarting}} {{.State.ExitCode}} ' +
  '{{if .State.Health}}{{.State.Health.Status}}{{end}}';

/**
 * Runs docker inspect without a shell. Any failure (no docker, daemon down, no such container) is
 * 'unavailable'. A container whose healthcheck reports "unhealthy" counts as failed.
 */
async function inspectContainer(container: string): Promise<ContainerState> {
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync('docker', ['inspect', '-f', INSPECT_FORMAT, container], {
      timeout: 10_000,
      windowsHide: true,
    }));
  } catch {
    return { kind: 'unavailable' };
  }
  const [status = '', restarting = '', exitCode = '', health = ''] = stdout.trim().split(' ');
  if (
    restarting === 'true' ||
    ['restarting', 'exited', 'dead'].includes(status) ||
    health === 'unhealthy'
  ) {
    return {
      kind: 'failed',
      summary: `status=${status} restarting=${restarting} exitCode=${exitCode} health=${health || 'none'}`,
    };
  }
  return { kind: 'ok' };
}

async function containerLogs(container: string): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync('docker', ['logs', '--tail', '30', container], {
      timeout: 10_000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    return `${stdout}${stderr}`.trim();
  } catch (error) {
    return `(could not read logs: ${error instanceof Error ? error.message : String(error)})`;
  }
}

/**
 * Polls the health endpoints until Vikunja answers, or the timeout expires.
 * With options.containers set, it also fails fast when one of them is restarting, has exited or is
 * unhealthy. If docker is unavailable it skips that check and keeps the plain HTTP wait.
 */
export async function waitForVikunja(
  env: Env,
  timeoutMs = 60_000,
  options: WaitOptions = {},
): Promise<string> {
  const candidates = [`${env.apiV2Url}/health`, `${env.apiV1Url}/info`];
  const deadline = Date.now() + timeoutMs;
  let lastProblem = 'no attempt made';
  let containers = options.containers ?? [];

  while (Date.now() < deadline) {
    for (const container of containers) {
      const state = await inspectContainer(container);
      if (state.kind === 'failed') {
        const logs = await containerLogs(container);
        throw new VikunjaAdminError(
          `Container ${container} is not running (${state.summary}). Last 30 log lines:\n${logs}`,
        );
      }
      if (state.kind === 'unavailable') {
        containers = []; // skip the docker check from now on
        break;
      }
    }
    for (const url of candidates) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
        if (response.ok) return url;
        lastProblem = `${url} -> HTTP ${String(response.status)}`;
      } catch (error) {
        lastProblem = `${url} -> ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new VikunjaAdminError(
    `Vikunja not ready after ${String(timeoutMs)} ms (last: ${lastProblem})`,
  );
}
