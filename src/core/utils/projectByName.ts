/**
 * Which project a name means, for a caller that types one (an agent's tools).
 *
 * A project has a folder name and a title (`projectDisplayName.ts`). An SC sees and says the title,
 * so a tool that took only the folder name sent an agent looking for a project that was there
 * (AI-86). Either is accepted, in any letter case. The folder name is tried first, exactly, so
 * nothing that worked before can change its meaning.
 *
 * @module core/utils/projectByName
 */

import { plainLine, plainName, type PlainText } from './plainText';
import type { ProjectNameParts } from './projectDisplayName';

/** The one project meant, or why there isn't one, in our words. */
export type ProjectByName<T> = { project: T } | { said: PlainText };

const sameName = (a: string | undefined, b: string): boolean =>
    a?.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Find a project by its folder name or its title.
 *
 * @param projects - the projects there are
 * @param asked - the folder name, or the title
 * @returns the project, or the refusal: no such project, or a title that several have
 */
export function projectByName<T extends ProjectNameParts>(
    projects: readonly T[],
    asked: string,
): ProjectByName<T> {
    const exact = projects.find((project) => project.name === asked);
    if (exact) return { project: exact };
    const matches = projects.filter(
        (project) => sameName(project.name, asked) || sameName(project.title, asked),
    );
    if (matches.length === 1) return { project: matches[0] };
    if (matches.length === 0)
        return { said: plainLine`There is no project named "${plainName(asked)}".` };
    const folders = plainName(matches.map((project) => project.name).join(', '));
    return {
        said: plainLine`Several projects are named "${plainName(asked)}": ${folders}. Use the folder name of the one you mean.`,
    };
}
