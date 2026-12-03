/**
 * The project folder an agent's `projectName` means (AI-86): the folder name itself, or the
 * project's title, by the same rule as every other tool that takes a project (`projectByName`).
 *
 * The handlers behind these tools go on taking a folder name, with their own guards on it.
 *
 * @module mcp/projectFolder
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { resolveProjectPath } from './projectSecurity';
import { readProjects } from './projectToolHandlers';
import { PlainError } from '@/core/utils/plainText';
import { projectByName } from '@/core/utils/projectByName';

/** Whether a project is in the folder of exactly this name: the usual case, with no other file read. */
async function isProjectFolder(projectsDir: string, name: string): Promise<boolean> {
    try {
        await fsPromises.stat(
            path.join(resolveProjectPath(projectsDir, name), '.demo-builder.json'),
        );
        return true;
    } catch {
        return false;
    }
}

/**
 * @param projectsDir - the projects root
 * @param asked - a folder name or a title
 * @returns the folder name
 * @throws PlainError when there is no such project, or several have the title
 */
export async function projectFolder(projectsDir: string, asked: string): Promise<string> {
    if (await isProjectFolder(projectsDir, asked)) return asked;
    const folders = (await readProjects(projectsDir)).map((project) => ({
        ...project,
        name: path.basename(project.path),
    }));
    const found = projectByName(folders, asked);
    if ('said' in found) throw new PlainError(found.said);
    return found.project.name;
}
