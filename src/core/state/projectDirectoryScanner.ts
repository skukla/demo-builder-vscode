/**
 * ProjectDirectoryScanner
 *
 * Scans the projects directory to find all valid demo projects.
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { resolveProjectsRoot } from '@/core/utils/projectsRoot';
import type { Logger } from '@/types/logger';

export interface ProjectSummary {
    /** The folder name. */
    name: string;
    /** What the SC called it; absent on a project made before titles, or with a project file that can't be read. */
    title?: string;
    path: string;
    lastModified: Date;
}

export class ProjectDirectoryScanner {
    private logger: Logger;

    constructor(logger: Logger) {
        this.logger = logger;
    }

    /**
     * Get all projects from the projects directory
     */
    async getAllProjects(): Promise<ProjectSummary[]> {
        // resolveProjectsRoot, not a hand-copied homedir expression: this scanner
        // feeds the activation AI-bundle sweep, which WRITES into every project it
        // finds. Bypassing the env override meant jest runs that exercise the real
        // activate() swept the developer's real ~/.demo-builder/projects
        // (2026-08-22: clobbered a real project's .mcp.json with mock paths).
        const projectsDir = resolveProjectsRoot();
        const projects: ProjectSummary[] = [];

        try {
            const entries = await fs.readdir(projectsDir, { withFileTypes: true });

            for (const entry of entries) {
                if (entry.isDirectory()) {
                    const projectPath = path.join(projectsDir, entry.name);
                    const manifestPath = path.join(projectPath, '.demo-builder.json');

                    // Check if it's a valid project (has manifest)
                    try {
                        await fs.access(manifestPath);
                        const stats = await fs.stat(manifestPath);

                        const title = await this.readTitle(manifestPath);

                        projects.push({
                            name: entry.name,
                            ...(title ? { title } : {}),
                            path: projectPath,
                            lastModified: stats.mtime,
                        });
                    } catch {
                        // Not a valid project (missing .demo-builder.json), skip silently
                        this.logger.debug(`Skipping directory without manifest: ${entry.name}`);
                    }
                }
            }

            // Sort by last modified (newest first)
            projects.sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
        } catch (error) {
            // Distinguish between "doesn't exist yet" and "permission denied"
            const nodeError = error as NodeJS.ErrnoException;
            if (nodeError.code === 'ENOENT') {
                this.logger.debug('Projects directory does not exist yet');
            } else {
                this.logger.error(
                    'Failed to read projects directory',
                    error instanceof Error ? error : undefined,
                );
            }
        }

        return projects;
    }

    /** A project file that can't be read still lists its project, under its folder name. */
    private async readTitle(manifestPath: string): Promise<string | undefined> {
        try {
            const { title } = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
            return typeof title === 'string' ? title : undefined;
        } catch {
            return undefined;
        }
    }
}
