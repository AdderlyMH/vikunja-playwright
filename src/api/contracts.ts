/**
 * Runtime contract for the responses we use. Hand-written and small on purpose: each schema lists
 * only fields that every real response carries and that tests rely on. It does not mirror the spec.
 *
 * `satisfies z.ZodType<Schema<'X'>>` ties each schema to the generated type: if the parsed output
 * stops being assignable to what the spec documents, typecheck fails.
 * z.object strips unknown keys. tests/api/contracts.spec.ts checks the raw keys against the spec.
 */
import { z } from 'zod';
import type { Schema } from './types.ts';

const id = z.number().int().positive();
const timestamp = z.iso.datetime();

export const UserSchema = z.object({
  id,
  username: z.string().min(1),
  name: z.string(),
  created: timestamp,
  updated: timestamp,
}) satisfies z.ZodType<Schema<'User'>>;
export type User = z.infer<typeof UserSchema>;

export const CurrentUserSchema = UserSchema.extend({
  is_local_user: z.boolean(),
  is_admin: z.boolean(),
  auth_provider: z.string(),
}) satisfies z.ZodType<Schema<'UserInfoBody'>>;
export type CurrentUser = z.infer<typeof CurrentUserSchema>;

export const TokenSchema = z.object({
  token: z.string().min(1),
}) satisfies z.ZodType<Schema<'AuthTokenBodyBody'>>;
export type Token = z.infer<typeof TokenSchema>;

export const ProjectSchema = z.object({
  id,
  title: z.string().min(1),
  description: z.string(),
  identifier: z.string(),
  hex_color: z.string(),
  is_archived: z.boolean(),
  is_favorite: z.boolean(),
  position: z.number(),
  owner: UserSchema,
  created: timestamp,
  updated: timestamp,
}) satisfies z.ZodType<Schema<'Project'>>;
export type Project = z.infer<typeof ProjectSchema>;

export const LabelSchema = z.object({
  id,
  title: z.string().min(1),
  description: z.string(),
  hex_color: z.string(),
  created_by: UserSchema,
  created: timestamp,
  updated: timestamp,
}) satisfies z.ZodType<Schema<'Label'>>;
export type Label = z.infer<typeof LabelSchema>;

export const TaskSchema = z.object({
  id,
  title: z.string().min(1),
  description: z.string(),
  project_id: id,
  done: z.boolean(),
  /** "0001-01-01T00:00:00Z" when not done (docs/findings.md F-008). */
  done_at: timestamp,
  /** 0 when unset. The UI labels 1 to 5 Low, Medium, High, Urgent, DO NOW. */
  priority: z.number().int(),
  /** "0001-01-01T00:00:00Z" when unset, never null or absent (F-008). */
  due_date: timestamp,
  index: z.number().int(),
  identifier: z.string(),
  labels: z.array(LabelSchema).nullable(),
  created_by: UserSchema,
  created: timestamp,
  updated: timestamp,
}) satisfies z.ZodType<Schema<'Task'>>;
export type Task = z.infer<typeof TaskSchema>;

/**
 * PUT /tasks/{task} response: `created_by` is null and `created` is the zero time, although the
 * stored task has both (docs/findings.md F-014). `null` is not allowed by the spec's `Task`, so
 * there is deliberately no `satisfies` check here.
 */
export const TaskReplaceResponseSchema = TaskSchema.extend({
  created_by: UserSchema.nullable(),
});
export type TaskReplaceResponse = z.infer<typeof TaskReplaceResponseSchema>;

/** Share permissions on `ProjectUser.permission`, as the UI's permission select labels them. */
export const SHARE_PERMISSION = { readOnly: 0, readWrite: 1, admin: 2 } as const;

/** POST /projects/{project}/users response: the project ↔ user relation (`id` is the relation's). */
export const ProjectUserSchema = z.object({
  id,
  username: z.string().min(1),
  permission: z.number().int().min(0).max(2),
  created: timestamp,
  updated: timestamp,
}) satisfies z.ZodType<Schema<'ProjectUser'>>;
export type ProjectUser = z.infer<typeof ProjectUserSchema>;

export const LabelTaskSchema = z.object({
  label_id: id,
  created: timestamp,
}) satisfies z.ZodType<Schema<'LabelTask'>>;
export type LabelTask = z.infer<typeof LabelTaskSchema>;

/**
 * Bulk replace echoes stubs: only `id` is real. Titles are empty, timestamps are zero and
 * `created_by` is null, which the spec does not allow (docs/findings.md F-005).
 */
export const LabelTaskBulkSchema = z.object({
  labels: z.array(z.object({ id })),
}) satisfies z.ZodType<Schema<'LabelTaskBulk'>>;
export type LabelTaskBulk = z.infer<typeof LabelTaskBulkSchema>;

export function paginated<Item extends z.ZodType>(item: Item) {
  return z.object({
    items: z.array(item).nullable(),
    page: z.number().int(),
    per_page: z.number().int(),
    total: z.number().int(),
    total_pages: z.number().int(),
  });
}

/**
 * An entry of `GET /projects` only. Besides real projects, the list returns every saved filter as a
 * pseudo-project with a negative id, −(filter id + 1), not counted in `total` (docs/findings.md
 * F-032). So a list entry's id is any non-zero integer; every other project response keeps
 * `ProjectSchema` and its `id > 0`.
 */
export const ProjectListEntrySchema = ProjectSchema.extend({
  id: z
    .number()
    .int()
    .refine((value) => value !== 0, 'a project id is never 0'),
}) satisfies z.ZodType<Schema<'Project'>>;
export type ProjectListEntry = z.infer<typeof ProjectListEntrySchema>;

export const ProjectPageSchema = paginated(ProjectListEntrySchema) satisfies z.ZodType<
  Schema<'PaginatedProject'>
>;
export const TaskPageSchema = paginated(TaskSchema) satisfies z.ZodType<Schema<'PaginatedTask'>>;
export const LabelPageSchema = paginated(LabelSchema) satisfies z.ZodType<
  Schema<'PaginatedLabelWithTaskID'>
>;

/** 204 No Content. The client maps an empty body to undefined. */
export const NoContentSchema = z.undefined();

/** Documented error body (`application/problem+json`, VikunjaErrorModel). */
export const ProblemSchema = z.object({
  status: z.number().int(),
  title: z.string(),
  detail: z.string(),
  code: z.number().int().exactOptional(),
  errors: z
    .array(z.object({ message: z.string(), location: z.string(), value: z.unknown() }))
    .exactOptional(),
}) satisfies z.ZodType<Schema<'VikunjaErrorModel'>>;
export type Problem = z.infer<typeof ProblemSchema>;

/**
 * Undocumented v1-style error body that the auth middleware returns for 401
 * (`application/json`, not problem+json; docs/findings.md F-001).
 */
export const LegacyErrorSchema = z.object({
  code: z.number().int(),
  message: z.string(),
});
export type LegacyError = z.infer<typeof LegacyErrorSchema>;
