import { LabelPageSchema, LabelSchema, NoContentSchema } from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { QueryParams, RequestBody } from '../types.ts';

export type LabelInput = RequestBody<'labels-create'>;
export type LabelListQuery = QueryParams<'labels-list'>;

export class LabelsClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  create(body: LabelInput) {
    return this.#http.send({
      method: 'POST',
      path: '/labels',
      body,
      expectStatus: 201,
      schema: LabelSchema,
    });
  }

  read(id: number) {
    return this.#http.send({
      method: 'GET',
      path: '/labels/{id}',
      params: { id },
      expectStatus: 200,
      schema: LabelSchema,
    });
  }

  remove(id: number) {
    return this.#http.send({
      method: 'DELETE',
      path: '/labels/{id}',
      params: { id },
      expectStatus: 204,
      schema: NoContentSchema,
    });
  }

  list(query: LabelListQuery = {}) {
    return this.#http.send({
      method: 'GET',
      path: '/labels',
      query,
      expectStatus: 200,
      schema: LabelPageSchema,
    });
  }
}
