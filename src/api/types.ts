/**
 * Type helpers over the types generated from the pinned spec (`npm run spec:types`).
 * Request types come from here, so a spec change shows up as a typecheck error.
 */
import type { components, operations, paths } from './generated/schema.d.ts';

export type Schemas = components['schemas'];
export type Schema<Name extends keyof Schemas> = Schemas[Name];

export type OperationId = keyof operations;
export type SpecPath = keyof paths;

type Operation<Op extends OperationId> = operations[Op];

/** Request body of an operation for one content type (default `application/json`). */
export type RequestBody<Op extends OperationId, ContentType extends string = 'application/json'> =
  Operation<Op> extends { requestBody: { content: infer Content } }
    ? ContentType extends keyof Content
      ? Content[ContentType]
      : never
    : never;

/** Body for `PATCH` with `Content-Type: application/merge-patch+json`. */
export type MergePatchBody<Op extends OperationId> = RequestBody<
  Op,
  'application/merge-patch+json'
>;

/** Query parameters of an operation (`never` when it has none). */
export type QueryParams<Op extends OperationId> = NonNullable<Operation<Op>['parameters']['query']>;

/** `'/tasks/{task}/labels/{label}'` → `'task' | 'label'`. */
type PlaceholderNames<Path extends string> = Path extends `${string}{${infer Name}}${infer Rest}`
  ? Name | PlaceholderNames<Rest>
  : never;

/** Values for every `{placeholder}` in a spec path. */
export type PathParams<Path extends SpecPath> = Readonly<
  Record<PlaceholderNames<Path>, string | number>
>;
