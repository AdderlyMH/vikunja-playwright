/**
 * Request-body builders with unique values. They are pure data: tests send them through the client.
 * Overrides are typed from the generated schema.
 */
import type { RegisterInput } from '../api/clients/auth.ts';
import type { LabelInput } from '../api/clients/labels.ts';
import type { ProjectInput } from '../api/clients/projects.ts';
import type { TaskInput } from '../api/clients/tasks.ts';
import { randomPassword, uniqueName } from './unique.ts';

export function buildProject(overrides: ProjectInput = {}): ProjectInput {
  return { title: uniqueName('project'), description: 'Created by the API suite', ...overrides };
}

export function buildTask(overrides: TaskInput = {}): TaskInput {
  return { title: uniqueName('task'), description: 'Created by the API suite', ...overrides };
}

export function buildLabel(overrides: LabelInput = {}): LabelInput {
  return { title: uniqueName('label'), ...overrides };
}

export interface UserCredentials {
  username: string;
  password: string;
  email: string;
}

/** Registration needs an email; without one the API answers 400 (docs/findings.md F-003). */
export function buildUserCredentials(): UserCredentials & RegisterInput {
  const username = uniqueName('user');
  return { username, password: randomPassword(), email: `${username}@example.test` };
}
