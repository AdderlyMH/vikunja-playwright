import { ProjectUserSchema } from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { RequestBody } from '../types.ts';

export type ProjectUserInput = RequestBody<'project-users-create'>;

/** Sharing a project with individual users (`/projects/{project}/users`). */
export class ProjectUsersClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  /**
   * POST /projects/{project}/users: shares the project with `username`. `permission` defaults to 0
   * (read only, see `SHARE_PERMISSION`). Observed errors: 409 code 7002 if the user already has
   * access, 404 code 1005 for an unknown user, 403 if the caller is not a project admin.
   */
  share(projectId: number, body: ProjectUserInput) {
    return this.#http.send({
      method: 'POST',
      path: '/projects/{project}/users',
      params: { project: projectId },
      body,
      expectStatus: 201,
      schema: ProjectUserSchema,
    });
  }
}
