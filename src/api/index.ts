import type { APIRequestContext } from '@playwright/test';
import { AuthClient } from './clients/auth.ts';
import { LabelsClient } from './clients/labels.ts';
import { ProjectUsersClient } from './clients/project-users.ts';
import { ProjectsClient } from './clients/projects.ts';
import { TaskLabelsClient } from './clients/task-labels.ts';
import { TasksClient } from './clients/tasks.ts';
import { ApiHttp } from './http.ts';

export interface ApiClient {
  readonly auth: AuthClient;
  readonly projects: ProjectsClient;
  readonly projectUsers: ProjectUsersClient;
  readonly tasks: TasksClient;
  readonly labels: LabelsClient;
  readonly taskLabels: TaskLabelsClient;
}

/** `context` must have baseURL `env.apiV2BaseUrl` (trailing slash), plus an Authorization header if needed. */
export function createApiClient(context: APIRequestContext): ApiClient {
  const http = new ApiHttp(context);
  return {
    auth: new AuthClient(http),
    projects: new ProjectsClient(http),
    projectUsers: new ProjectUsersClient(http),
    tasks: new TasksClient(http),
    labels: new LabelsClient(http),
    taskLabels: new TaskLabelsClient(http),
  };
}

export { ApiError, type ApiResponse, type Exchange } from './http.ts';
