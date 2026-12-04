/**
 * Read-only access to the pinned spec at runtime, for spec-vs-reality checks only.
 * Request and response types come from generated/schema.d.ts, not from here.
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Schemas } from './types.ts';

export const SPEC_FILE = new URL('../../openapi/vikunja-2.8.0.json', import.meta.url);

const SpecSchema = z.object({
  components: z.object({
    schemas: z.record(z.string(), z.object({ properties: z.record(z.string(), z.unknown()) })),
  }),
});

let cache: z.infer<typeof SpecSchema> | undefined;

function loadSpec(): z.infer<typeof SpecSchema> {
  cache ??= SpecSchema.parse(JSON.parse(readFileSync(SPEC_FILE, 'utf8')));
  return cache;
}

/** Property names the spec documents for a component schema. */
export function specPropertyNames(name: keyof Schemas): Set<string> {
  const schema = loadSpec().components.schemas[name];
  if (!schema) throw new Error(`Schema ${name} is not in ${SPEC_FILE.pathname}`);
  return new Set(Object.keys(schema.properties));
}

/** Keys of a raw JSON object that the spec does not document (it declares additionalProperties: false). */
export function undocumentedKeys(body: unknown, name: keyof Schemas): string[] {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error(`Expected a JSON object for ${name}, got ${JSON.stringify(body)}`);
  }
  const documented = specPropertyNames(name);
  return Object.keys(body).filter((key) => !documented.has(key));
}
