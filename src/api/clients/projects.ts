import { NoContentSchema, ProjectPageSchema, ProjectSchema } from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { MergePatchBody, QueryParams, RequestBody } from '../types.ts';

export type ProjectInput = RequestBody<'projects-create'>;
export type ProjectReplaceInput = RequestBody<'projects-update'>;
export type ProjectPatchInput = MergePatchBody<'patch-projects-read'>;
export type ProjectListQuery = QueryParams<'projects-list'>;

export class ProjectsClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  create(body: ProjectInput) {
    return this.#http.send({
      method: 'POST',
      path: '/projects',
      body,
      expectStatus: 201,
      schema: ProjectSchema,
    });
  }

  read(id: number) {
    return this.#http.send({
      method: 'GET',
      path: '/projects/{id}',
      params: { id },
      expectStatus: 200,
      schema: ProjectSchema,
    });
  }

  /** PUT /projects/{id}. Omitted fields are kept, not cleared, unlike tasks (docs/findings.md F-004). */
  replace(id: number, body: ProjectReplaceInput) {
    return this.#http.send({
      method: 'PUT',
      path: '/projects/{id}',
      params: { id },
      body,
      expectStatus: 200,
      schema: ProjectSchema,
    });
  }

  /** PATCH /projects/{id} as a JSON merge patch. */
  patch(id: number, body: ProjectPatchInput) {
    return this.#http.send({
      method: 'PATCH',
      path: '/projects/{id}',
      params: { id },
      body,
      contentType: 'application/merge-patch+json',
      expectStatus: 200,
      schema: ProjectSchema,
    });
  }

  /** DELETE /projects/{id}: moves the project to the trash. */
  remove(id: number) {
    return this.#http.send({
      method: 'DELETE',
      path: '/projects/{id}',
      params: { id },
      expectStatus: 204,
      schema: NoContentSchema,
    });
  }

  list(query: ProjectListQuery = {}) {
    return this.#http.send({
      method: 'GET',
      path: '/projects',
      query,
      expectStatus: 200,
      schema: ProjectPageSchema,
    });
  }
}
