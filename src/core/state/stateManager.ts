/**
 * StateManager
 *
 * Central orchestrator for project state management. Delegates to specialized services:
 * - ProjectFileLoader: Loading projects from disk
 * - ProjectConfigWriter: Writing project config files
 * - RecentProjectsManager: Managing recent projects list
 * - ProjectDirectoryScanner: Scanning projects directory
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { ProjectConfigWriter } from './projectConfigWriter';
import { ProjectDirectoryScanner, ProjectSummary } from './projectDirectoryScanner';
import { ProjectFileLoader } from './projectFileLoader';
import { RecentProjectsManager, RecentProject } from './recentProjectsManager';
import { getLogger } from '@/core/logging/debugLogger';
import { ExecutionLock } from '@/core/utils/executionLock';
import { writeFileAtomic } from '@/core/utils/writeFileAtomic';
import { ProcessInfo, Project, StateData } from '@/types/base';
import type { StateManager as StateManagerInterface } from '@/types/state';
import { parseJSON } from '@/types/typeGuards';

/**
 * Declared `implements` on 2026-09-01. The class already satisfied the interface
 * exactly — tsc reported zero errors the moment the clause was added — but nothing
 * said so, so nothing kept it true. Two types share this name (this class and the
 * interface in `@/types/state`) and consumers pick one; without the clause, a
 * method added here and not there, or vice versa, would only surface as a cast at
 * some call site.
 */
export class StateManager implements StateManagerInterface {
    // Serialize save operations to prevent concurrent writes racing on temp file
    // (Multiple concurrent saveProject calls would all write to same .tmp file,
    // causing ENOENT when first rename succeeds and deletes it before others complete)
    private static saveLock = new ExecutionLock('StateManager.save');

    private context: vscode.ExtensionContext;
    private state: StateData;
    private stateFile: string;
    private _onProjectChanged = new vscode.EventEmitter<Project | undefined>();
    readonly onProjectChanged = this._onProjectChanged.event;
    private logger = getLogger();

    // Delegated services
    private projectFileLoader: ProjectFileLoader;
    private projectConfigWriter: ProjectConfigWriter;
    private recentProjectsManager: RecentProjectsManager;
    private projectDirectoryScanner: ProjectDirectoryScanner;

    // Dirty tracking - tracks fields modified by background operations
    // Background ops call markDirty() instead of saveProject()
    // Only explicit user actions should call saveProject()
    private dirtyFields: Set<keyof Project> = new Set();

    // Each project's mesh status as last saved here, by path. The manifest does not hold it, and a
    // project need not be open to have one: the projects list works it out for every project.
    private meshStatuses = new Map<string, Project['meshStatusSummary']>();

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.stateFile = path.join(os.homedir(), '.demo-builder', 'state.json');
        this.state = {
            version: 1,
            currentProject: undefined,
            processes: new Map(),
            lastUpdated: new Date(),
        };

        // Initialize delegated services
        this.projectFileLoader = new ProjectFileLoader(this.logger, context.globalState);
        this.projectConfigWriter = new ProjectConfigWriter(this.logger);
        this.recentProjectsManager = new RecentProjectsManager(this.logger);
        this.projectDirectoryScanner = new ProjectDirectoryScanner(this.logger);
    }

    public async initialize(): Promise<void> {
        // Ensure directory exists
        const dir = path.dirname(this.stateFile);
        try {
            await fs.mkdir(dir, { recursive: true });
        } catch (error) {
            this.logger.error(
                'Failed to create state directory',
                error instanceof Error ? error : undefined,
            );
        }

        // Load existing state
        await this.loadState();
    }

    private async loadState(): Promise<void> {
        try {
            const data = await fs.readFile(this.stateFile, 'utf-8');
            // Support both old format (currentProject) and new format (currentProjectPath)
            const parsed = parseJSON<{
                version?: number;
                currentProjectPath?: string;
                currentProject?: Project; // Legacy: for migration from old state files
                processes?: Record<string, ProcessInfo>;
                lastUpdated?: string;
            }>(data);
            if (!parsed) {
                this.logger.warn('Failed to parse state file, using defaults');
                return;
            }

            // Get project path (new format) or extract from legacy format
            const projectPath = parsed.currentProjectPath || parsed.currentProject?.path;
            let validProject: Project | undefined = undefined;

            if (projectPath) {
                try {
                    await fs.access(projectPath);

                    // Load project from manifest - the ONLY source of truth for project data
                    const freshProject = await this.projectFileLoader.loadProject(
                        projectPath,
                        () => vscode.window.terminals,
                    );

                    if (freshProject) {
                        this.logger.debug(
                            `[StateManager] Loaded project from manifest: ` +
                                `selectedPackage=${freshProject.selectedPackage}, selectedStack=${freshProject.selectedStack}`,
                        );
                        validProject = freshProject;
                    } else {
                        this.logger.warn(
                            `[StateManager] Failed to load project from manifest at ${projectPath}`,
                        );
                    }
                } catch {
                    // Project path doesn't exist, clear it
                    this.logger.warn(
                        `Project path ${projectPath} does not exist, clearing project`,
                    );
                }
            }

            this.state = {
                version: parsed.version || 1,
                currentProject: validProject,
                processes: new Map(Object.entries(parsed.processes || {})),
                lastUpdated: new Date(parsed.lastUpdated || Date.now()),
            };
        } catch {
            // State file doesn't exist or is invalid, use defaults
            this.logger.info('No existing state found, using defaults');
        }
    }

    private async saveState(): Promise<void> {
        try {
            this.state.lastUpdated = new Date();

            // IMPORTANT: Only persist the project PATH, not the full project data.
            // The manifest (.demo-builder.json) is the single source of truth for project data.
            // This eliminates sync issues between state.json and the manifest.
            const data = {
                version: this.state.version,
                currentProjectPath: this.state.currentProject?.path,
                processes: Object.fromEntries(this.state.processes),
                lastUpdated: this.state.lastUpdated,
            };

            // Atomic (temp + rename): getCurrentProject now reads this file on
            // every call, from every window. A plain writeFile leaves a window
            // where a concurrent reader sees a truncated file. The reader treats
            // a parse failure as "no pointer" and falls back to its in-memory
            // copy, so a torn read was a silently wrong project rather than an
            // error.
            await writeFileAtomic(this.stateFile, JSON.stringify(data, null, 2));
        } catch (error) {
            this.logger.error('Failed to save state', error instanceof Error ? error : undefined);
            throw error;
        }
    }

    /**
     * Check if a path exists on the filesystem
     */
    private async checkPathExists(pathToCheck: string): Promise<boolean> {
        try {
            await fs.access(pathToCheck);
            return true;
        } catch {
            return false;
        }
    }

    public async hasProject(): Promise<boolean> {
        return this.state.currentProject !== undefined;
    }

    /**
     * The current-project path as it stands ON DISK.
     *
     * `state.json` is the cross-window authority for which project is selected;
     * in-memory state is a per-window copy loaded once at `initialize()`. Returns
     * undefined when there is no pointer, the file is unreadable, or a concurrent
     * write is caught mid-flight — every one of which means "fall back to what
     * this window holds".
     */
    private async readPointerPathFromDisk(): Promise<string | undefined> {
        try {
            const data = await fs.readFile(this.stateFile, 'utf-8');
            const parsed = parseJSON<{
                currentProjectPath?: string;
                currentProject?: Project; // legacy format, same as loadState()
            }>(data);
            return parsed?.currentProjectPath ?? parsed?.currentProject?.path;
        } catch {
            return undefined;
        }
    }

    public async getCurrentProject(): Promise<Project | undefined> {
        // The PATH comes from disk, the DATA from that project's manifest.
        //
        // In-memory state is loaded once at initialize() and there is no watcher
        // on the state file, so a window that did not make the selection held a
        // stale pointer forever — and answered confidently, because the manifest
        // really was re-read. Right data, wrong project. That bit the MCP surface
        // hardest (every window binds the same socket name and the last to bind
        // serves), but it is not MCP-specific.
        //
        // Reading the pointer per call also makes the read self-healing: the
        // window's in-memory copy converges on the next call.
        //
        // Falls back to the in-memory path when disk has no pointer, so a project
        // held in memory but never persisted still resolves.
        const pointerPath =
            (await this.readPointerPathFromDisk()) ?? this.state.currentProject?.path;

        if (pointerPath) {
            try {
                // A read: no save during status bar polling. This window's in-memory copy
                // converges on the pointer here.
                const freshProject = await this.loadProjectFromPath(pointerPath, () => vscode.window.terminals);
                if (freshProject !== null) {
                    this.state.currentProject = freshProject;
                    return freshProject;
                }
            } catch {
                // A reload that throws is answered exactly as a null load is:
                // with what this window already holds. The loader itself never
                // throws (it returns null for every failure), so this is the
                // defensive path for a collaborator that does.
            }
        }
        return this.state.currentProject;
    }

    public async saveProject(project: Project): Promise<void> {
        const stack = new Error().stack?.split('\n').slice(2, 5).join(' <- ') || 'unknown';
        this.logger.trace(
            `[StateManager] saveProject called for ${project.name}, caller: ${stack}`,
        );

        // Serialize save operations to prevent concurrent writes racing on temp file
        return StateManager.saveLock.run(async () => {
            // GUARD: Prevent stale background saves from recreating deleted projects
            const projectPathExists = await this.checkPathExists(project.path);

            if (!projectPathExists && !this.state.currentProject) {
                return;
            }

            this.state.currentProject = project;
            this.meshStatuses.set(project.path, project.meshStatusSummary);
            await this.saveState();

            // Save project-specific config via delegated service
            await this.projectConfigWriter.saveProjectConfig(
                project,
                this.state.currentProject?.path,
            );

            // Clear dirty state after successful save
            this.dirtyFields.clear();

            // Update context variable for view switching
            await vscode.commands.executeCommand('setContext', 'demoBuilder.projectLoaded', true);

            // Notify listeners
            this._onProjectChanged.fire(project);
        });
    }

    /**
     * Persist a project's manifest to disk without touching `currentProject`
     * or firing change events. Use this from home-screen actions that mutate
     * a project the user has not selected — pin toggle on the projects list,
     * for example. Goes through the same atomic writer as `saveProject`.
     */
    public async saveProjectConfigOnly(project: Project): Promise<void> {
        return StateManager.saveLock.run(async () => {
            if (project.meshStatusSummary) {
                this.meshStatuses.set(project.path, project.meshStatusSummary);
            }
            await this.projectConfigWriter.saveProjectConfig(
                project,
                this.state.currentProject?.path,
            );
        });
    }

    // =========================================================================
    // Dirty Tracking
    // Background operations should call markDirty() instead of saveProject().
    // Only explicit user actions trigger actual saves.
    // =========================================================================

    /**
     * Mark a project field as dirty (changed but not yet saved).
     * Background operations should use this instead of saveProject().
     * @param field - The field that changed (e.g., 'appBuilderComponents')
     */
    public markDirty(field: keyof Project): void {
        this.dirtyFields.add(field);
        this.logger.debug(`[StateManager] Marked field dirty: ${field}`);
    }

    /**
     * Check if project has unsaved changes
     * @returns true if any fields are marked dirty
     */
    public isDirty(): boolean {
        return this.dirtyFields.size > 0;
    }

    /**
     * Get the set of dirty fields
     * @returns ReadonlySet of field names that have been marked dirty
     */
    public getDirtyFields(): ReadonlySet<keyof Project> {
        return this.dirtyFields;
    }

    /**
     * Clear dirty state (called automatically after saveProject)
     */
    public clearDirty(): void {
        this.dirtyFields.clear();
    }

    public async clearProject(): Promise<void> {
        this.state.currentProject = undefined;
        this.state.processes.clear();
        this.dirtyFields.clear();
        await this.saveState();

        await vscode.commands.executeCommand('setContext', 'demoBuilder.projectLoaded', false);
        this._onProjectChanged.fire(undefined);
    }

    public async clearAll(): Promise<void> {
        this.state = {
            version: 1,
            currentProject: undefined,
            processes: new Map(),
            lastUpdated: new Date(),
        };
        this.dirtyFields.clear();

        await this.context.workspaceState.update('demoBuilder.state', undefined);

        try {
            await fs.unlink(this.stateFile);
        } catch {
            // Ignore if file doesn't exist
        }

        await vscode.commands.executeCommand('setContext', 'demoBuilder.projectLoaded', false);
        this._onProjectChanged.fire(undefined);
    }

    public async addProcess(name: string, info: ProcessInfo): Promise<void> {
        this.state.processes.set(name, info);
        await this.saveState();
    }

    public async removeProcess(name: string): Promise<void> {
        this.state.processes.delete(name);
        await this.saveState();
    }

    public async getProcess(name: string): Promise<ProcessInfo | undefined> {
        return this.state.processes.get(name);
    }

    // Recent Projects Management (delegated)

    public async getRecentProjects(): Promise<RecentProject[]> {
        return this.recentProjectsManager.getAll();
    }

    public async addToRecentProjects(project: Project): Promise<void> {
        return this.recentProjectsManager.add(project);
    }

    public async removeFromRecentProjects(projectPath: string): Promise<void> {
        return this.recentProjectsManager.remove(projectPath);
    }

    // Project Loading (delegated)

    /**
     * Read a project from its directory. A read only: it saves nothing and leaves the open project
     * alone. Opening one is {@link openProject}.
     *
     * The two were one call, opening and saving by default, and every read that forgot the
     * `persistAfterLoad: false` it needed moved the open project to whatever it read: the
     * home-screen kebab (2026-08-16), Check for Updates (2026-10-23), and the upkeep sweeps on a
     * DA.live sign-in, mid-wizard (walk F206, 2026-11-17). A read can no longer do that.
     *
     * The manifest (.demo-builder.json) is the SINGLE SOURCE OF TRUTH for project data.
     *
     * @param projectPath - Path to the project directory
     * @param terminalProvider - Optional function to get terminals (for testing)
     */
    public async loadProjectFromPath(
        projectPath: string,
        terminalProvider: () => readonly vscode.Terminal[] = () => vscode.window.terminals,
    ): Promise<Project | null> {
        const project = await this.projectFileLoader.loadProject(projectPath, terminalProvider);
        // Preserve runtime-only state not stored in the manifest
        if (project && this.meshStatuses.has(projectPath)) {
            project.meshStatusSummary = this.meshStatuses.get(projectPath);
        }
        return project;
    }

    /**
     * Open a project: read it, make it the open project, save, and add it to the recent list. For
     * what a person or a command means as "open this one"; a read is {@link loadProjectFromPath}.
     */
    public async openProject(
        projectPath: string,
        terminalProvider?: () => readonly vscode.Terminal[],
    ): Promise<Project | null> {
        const project = await this.loadProjectFromPath(projectPath, terminalProvider);
        if (project) {
            await this.saveProject(project);
            await this.addToRecentProjects(project);
        }
        return project;
    }

    // Project Directory Scanning (delegated)

    /**
     * Get all projects from the projects directory
     */
    public async getAllProjects(): Promise<ProjectSummary[]> {
        return this.projectDirectoryScanner.getAllProjects();
    }

    public dispose(): void {
        this._onProjectChanged.dispose();
    }
}
