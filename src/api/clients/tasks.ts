import {
  NoContentSchema,
  TaskPageSchema,
  TaskReplaceResponseSchema,
  TaskSchema,
} from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { MergePatchBody, QueryParams, RequestBody } from '../types.ts';

export type TaskInput = RequestBody<'tasks-create'>;
export type TaskReplaceInput = RequestBody<'tasks-update'>;
export type TaskPatchInput = MergePatchBody<'patch-tasks-read'>;
export type TaskListQuery = QueryParams<'project-tasks-list'>;

export class TasksClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  create(projectId: number, body: TaskInput) {
    return this.#http.send({
      method: 'POST',
      path: '/projects/{project}/tasks',
      params: { project: projectId },
      body,
      expectStatus: 201,
      schema: TaskSchema,
    });
  }

  read(id: number) {
    return this.#http.send({
      method: 'GET',
      path: '/tasks/{task}',
      params: { task: id },
      expectStatus: 200,
      schema: TaskSchema,
    });
  }

  /** PUT /tasks/{task}: a real replace (omitted fields are reset). Response quirks: F-014. */
  replace(id: number, body: TaskReplaceInput) {
    return this.#http.send({
      method: 'PUT',
      path: '/tasks/{task}',
      params: { task: id },
      body,
      expectStatus: 200,
      schema: TaskReplaceResponseSchema,
    });
  }

  /** PATCH /tasks/{task} as a JSON merge patch. */
  patch(id: number, body: TaskPatchInput) {
    return this.#http.send({
      method: 'PATCH',
      path: '/tasks/{task}',
      params: { task: id },
      body,
      contentType: 'application/merge-patch+json',
      expectStatus: 200,
      schema: TaskSchema,
    });
  }

  /** DELETE /tasks/{task}: moves the task to the trash. */
  remove(id: number) {
    return this.#http.send({
      method: 'DELETE',
      path: '/tasks/{task}',
      params: { task: id },
      expectStatus: 204,
      schema: NoContentSchema,
    });
  }

  /** GET /projects/{project}/tasks, e.g. `{ filter: 'done = true' }`. */
  listInProject(projectId: number, query: TaskListQuery = {}) {
    return this.#http.send({
      method: 'GET',
      path: '/projects/{project}/tasks',
      params: { project: projectId },
      query,
      expectStatus: 200,
      schema: TaskPageSchema,
    });
  }
}
