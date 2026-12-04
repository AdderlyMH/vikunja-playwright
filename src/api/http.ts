/**
 * Thin layer over Playwright's APIRequestContext. Every call returns an ApiResponse. `data()` checks
 * the expected success status and parses the body with its Zod contract. `problem()` and
 * `legacyError()` parse error bodies. A failure throws ApiError with a redacted request/response
 * sample that can be pasted into docs/findings.md.
 */
import type { APIRequestContext } from '@playwright/test';
import type { z } from 'zod';
import { LegacyErrorSchema, ProblemSchema, type LegacyError, type Problem } from './contracts.ts';
import type { PathParams, SpecPath } from './types.ts';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type QueryValue = string | number | boolean | readonly (string | number)[] | null | undefined;
export type Query = Readonly<Record<string, QueryValue>>;

export interface Exchange {
  request: { method: HttpMethod; url: string; contentType?: string; body?: unknown };
  response: { status: number; contentType?: string; body: unknown };
}

export class ApiError extends Error {
  override name = 'ApiError';
  readonly exchange: Exchange;

  constructor(message: string, exchange: Exchange, options?: ErrorOptions) {
    super(`${message}\n${JSON.stringify(exchange, null, 2)}`, options);
    this.exchange = exchange;
  }
}

export interface ApiResponse<T> {
  readonly status: number;
  readonly contentType: string | undefined;
  /** Raw parsed JSON (or text, or undefined for an empty body). Use it for spec-vs-reality checks. */
  readonly body: unknown;
  readonly exchange: Exchange;
  /** Asserts the expected success status and returns the body parsed by its contract. */
  data(): T;
  /** Parses a documented problem+json error body. */
  problem(): Problem;
  /** Parses the undocumented v1-style `{code, message}` body (401 from the auth middleware). */
  legacyError(): LegacyError;
}

export interface SendOptions<Path extends SpecPath, T> {
  method: HttpMethod;
  path: Path;
  params?: PathParams<Path>;
  query?: Query;
  body?: unknown;
  /** Defaults to application/json when there is a body. */
  contentType?: 'application/json' | 'application/merge-patch+json';
  expectStatus: number;
  schema: z.ZodType<T>;
}

const REDACTED_KEYS = new Set(['password', 'token', 'old_password', 'new_password']);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        REDACTED_KEYS.has(key) ? '<redacted>' : redact(inner),
      ]),
    );
  }
  return value;
}

/** Fills `{placeholders}` and drops the leading slash so the baseURL's /api/v2/ prefix is kept. */
function buildPath<Path extends SpecPath>(template: Path, params?: PathParams<Path>): string {
  const filled = template.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value: unknown = params
      ? Object.getOwnPropertyDescriptor(params, name)?.value
      : undefined;
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(`Missing path parameter "${name}" for ${template}`);
    }
    return encodeURIComponent(String(value));
  });
  return filled.replace(/^\/+/, '');
}

function buildQuery(query: Query | undefined): string {
  if (!query) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, String(item));
    } else {
      search.append(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function parseBody(text: string): unknown {
  if (text === '') return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return text;
  }
}

export class ApiHttp {
  readonly #context: APIRequestContext;

  constructor(context: APIRequestContext) {
    this.#context = context;
  }

  async send<Path extends SpecPath, T>(options: SendOptions<Path, T>): Promise<ApiResponse<T>> {
    const url = buildPath(options.path, options.params) + buildQuery(options.query);
    const hasBody = options.body !== undefined;
    const requestContentType = hasBody ? (options.contentType ?? 'application/json') : undefined;

    const response = await this.#context.fetch(url, {
      method: options.method,
      ...(requestContentType !== undefined && {
        headers: { 'Content-Type': requestContentType },
        // Serialized here so Playwright keeps our Content-Type (merge-patch) unchanged.
        data: JSON.stringify(options.body),
      }),
    });

    const body = parseBody(await response.text());
    const contentType = response.headers()['content-type'];
    const exchange: Exchange = {
      request: {
        method: options.method,
        url: response.url(),
        ...(requestContentType !== undefined && { contentType: requestContentType }),
        ...(hasBody && { body: redact(options.body) }),
      },
      response: {
        status: response.status(),
        ...(contentType !== undefined && { contentType }),
        body: redact(body),
      },
    };

    const parseWith = <R>(schema: z.ZodType<R>, label: string): R => {
      const result = schema.safeParse(body);
      if (!result.success) {
        throw new ApiError(
          `${label} does not match its contract: ${result.error.message}`,
          exchange,
        );
      }
      return result.data;
    };

    return {
      status: response.status(),
      contentType,
      body,
      exchange,
      data: () => {
        if (response.status() !== options.expectStatus) {
          throw new ApiError(
            `${options.method} ${options.path}: expected HTTP ${String(options.expectStatus)}, got ${String(response.status())}`,
            exchange,
          );
        }
        return parseWith(options.schema, `${options.method} ${options.path} response`);
      },
      problem: () => parseWith(ProblemSchema, 'Error body (problem+json)'),
      legacyError: () => parseWith(LegacyErrorSchema, 'Error body (legacy {code, message})'),
    };
  }
}
