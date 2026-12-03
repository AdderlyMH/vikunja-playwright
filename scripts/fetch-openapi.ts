// Saves the running container's own v2 OpenAPI spec to openapi/vikunja-<version>.json.
// That file, not try.vikunja.io, is the source of truth for the pinned image.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../src/config/env.ts';

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} -> HTTP ${String(response.status)}`);
  return response.json();
}

try {
  const info = (await getJson(`${env.apiV2Url}/info`)) as { version?: unknown };
  const version = typeof info.version === 'string' ? info.version.replace(/^v/, '') : 'unknown';
  const spec = await getJson(`${env.apiV2Url}/openapi.json`);

  const dir = path.join(import.meta.dirname, '..', 'openapi');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `vikunja-${version}.json`);
  await writeFile(file, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  console.log(`Saved ${path.relative(process.cwd(), file)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
