import type { Project } from '../../../src/api/contracts.ts';

/**
 * The stable fields of a project, for comparing a create response with later reads. Timestamps are
 * left out: the create response has nanosecond precision and zero-time owner dates, while reads
 * return whole seconds (docs/findings.md F-013).
 */
export function projectIdentity(project: Project) {
  return {
    id: project.id,
    title: project.title,
    description: project.description,
    identifier: project.identifier,
    hex_color: project.hex_color,
    is_archived: project.is_archived,
    is_favorite: project.is_favorite,
    position: project.position,
    owner: { id: project.owner.id, username: project.owner.username },
  };
}
