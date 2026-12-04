import {
  LabelPageSchema,
  LabelTaskBulkSchema,
  LabelTaskSchema,
  NoContentSchema,
} from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { RequestBody } from '../types.ts';

export type LabelTaskInput = RequestBody<'task-labels-create'>;
export type LabelTaskBulkInput = RequestBody<'task-labels-bulk-replace'>;

/** The task-label relation: /tasks/{task}/labels. */
export class TaskLabelsClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  attach(taskId: number, labelId: number) {
    const body: LabelTaskInput = { label_id: labelId };
    return this.#http.send({
      method: 'POST',
      path: '/tasks/{task}/labels',
      params: { task: taskId },
      body,
      expectStatus: 201,
      schema: LabelTaskSchema,
    });
  }

  list(taskId: number) {
    return this.#http.send({
      method: 'GET',
      path: '/tasks/{task}/labels',
      params: { task: taskId },
      expectStatus: 200,
      schema: LabelPageSchema,
    });
  }

  /** PUT /tasks/{task}/labels/bulk: the task ends up with exactly these labels. */
  replaceAll(taskId: number, labelIds: readonly number[]) {
    const body: LabelTaskBulkInput = { labels: labelIds.map((id) => ({ id })) };
    return this.#http.send({
      method: 'PUT',
      path: '/tasks/{task}/labels/bulk',
      params: { task: taskId },
      body,
      expectStatus: 200,
      schema: LabelTaskBulkSchema,
    });
  }

  detach(taskId: number, labelId: number) {
    return this.#http.send({
      method: 'DELETE',
      path: '/tasks/{task}/labels/{label}',
      params: { task: taskId, label: labelId },
      expectStatus: 204,
      schema: NoContentSchema,
    });
  }
}
