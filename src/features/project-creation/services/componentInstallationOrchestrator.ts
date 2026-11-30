/**
 * ComponentInstallationOrchestrator
 *
 * Handles the parallel cloning and installation of project components.
 * Phase 1: Clone all components (download source)
 * Phase 2: Install npm dependencies for all components
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { ProgressTracker } from '../handlers/shared';
import { installAiDefaultsMcpTools } from './aiBundle/aiDefaultsInstaller';
import { projectNeedsAppBuilderTooling } from './aiBundle/aiToolingGate';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { PlainError, plainLine, plainName } from '@/core/utils/plainText';
import { ComponentManager } from '@/features/components/services/componentManager';
import type { Project } from '@/types/base';
import type { TransformedComponentDefinition } from '@/types/components';
import type { Logger } from '@/types/logger';

export interface ComponentDefinitionEntry {
    definition: TransformedComponentDefinition;
    type: string;
    installOptions: {
        skipDependencies?: boolean;
    };
}

export interface InstallationContext {
    project: Project;
    componentDefinitions: Map<string, ComponentDefinitionEntry>;
    progressTracker: ProgressTracker;
    logger: Logger;
    saveProject: () => Promise<void>;
    /** ADR-015: the shell executor, supplied by whichever boundary builds this. */
    commandManager: CommandExecutor;
    /**
     * Optional override for components directory.
     * Used in edit mode to install to a temp directory before atomic swap.
     */
    componentsDir?: string;
}

/**
 * Line 2 while components download: the component's name when there is one, else how many.
 * They download side by side, so no single one is "current" when there are several.
 */
export function downloadingLine(definitions: InstallationContext['componentDefinitions']): string {
    const names = Array.from(definitions.values()).map(({ definition }) => definition.name);
    return names.length === 1 ? `Downloading ${names[0]}` : `Downloading ${names.length} components`;
}

/**
 * Phase 1: Clone all components in parallel
 *
 * Downloads source code without running npm install.
 */
export async function cloneAllComponents(context: InstallationContext): Promise<void> {
    const { project, componentDefinitions, progressTracker, logger, saveProject, componentsDir } =
        context;

    progressTracker(OPERATION_STAGES.downloadingComponents.label, 25, downloadingLine(componentDefinitions));
    logger.debug('[Project Creation] Phase 1: Downloading components');

    // Determine target directory: use override if provided (edit mode), otherwise default
    const targetComponentsDir = componentsDir || path.join(project.path, 'components');

    // Ensure target directory exists
    await fsPromises.mkdir(targetComponentsDir, { recursive: true });

    if (componentsDir) {
        logger.debug(`[Project Creation] Using custom components directory: ${componentsDir}`);
    }

    const componentManager = new ComponentManager(logger, context.commandManager);

    // Clone all components in parallel
    const clonePromises = Array.from(componentDefinitions.entries()).map(
        async ([compId, { definition, installOptions }]) => {
            logger.debug(`[Project Creation] Cloning: ${definition.name}`);

            // Clone without npm install (skipDependencies: true)
            // Pass custom componentsDir through options for edit mode (atomic swap)
            const optionsWithDir = componentsDir
                ? { ...installOptions, componentsDir: targetComponentsDir }
                : installOptions;

            const result = await componentManager.installComponent(
                project,
                definition,
                optionsWithDir,
            );

            if (!result.success || !result.component) {
                throw new PlainError(
                    plainLine`Failed to download ${plainName(definition.name)}.`,
                    `Failed to clone ${definition.name}: ${result.error}`,
                );
            }

            return { compId, component: result.component };
        },
    );

    const cloneResults = await Promise.all(clonePromises);

    // Update project with all cloned components
    if (!project.componentInstances) {
        project.componentInstances = {};
    }
    for (const { compId, component } of cloneResults) {
        project.componentInstances[compId] = component;
    }

    // Save project state after all clones (show components in sidebar)
    await saveProject();
    logger.debug('[Project Creation] Phase 1 complete: All components downloaded');
}

/**
 * Phase 2: Install npm dependencies for all components in parallel
 */
export async function installAllComponents(context: InstallationContext): Promise<void> {
    const { project, componentDefinitions, progressTracker, logger } = context;

    progressTracker(OPERATION_STAGES.installingComponents.label, 40, 'Installing dependencies');
    logger.debug('[Project Creation] Phase 2: Installing components');

    const componentManager = new ComponentManager(logger, context.commandManager);

    // Run npm install for all components in parallel
    const installPromises = Array.from(componentDefinitions.entries()).map(
        async ([compId, { definition }]) => {
            const componentPath = project.componentInstances?.[compId]?.path;
            if (!componentPath) return { compId, success: true };

            logger.debug(`[Project Creation] npm install: ${definition.name}`);

            const installResult = await componentManager.installNpmDependencies(
                componentPath,
                definition,
            );

            if (!installResult.success) {
                throw new PlainError(
                    plainLine`Failed to install ${plainName(definition.name)}.`,
                    `Failed to install ${definition.name}: ${installResult.error}`,
                );
            }

            return { compId, success: true };
        },
    );

    await Promise.all(installPromises);

    // App Builder-adjacent projects (EDS storefront, mesh, or attached App
    // Builder component) get the ai-defaults MCP tools installed into a
    // per-project isolated dir (`<project>/.demo-builder-mcp/`), decoupled from
    // the storefront manifest (whose `npm install` can abort on b2b @dropins).
    // NON-FATAL: MCP tooling is optional — a failure here must never abort
    // project creation, so log a warning and carry on.
    if (projectNeedsAppBuilderTooling(project)) {
        const mcpResult = await installAiDefaultsMcpTools(
            project.path,
            project,
            context.commandManager,
            (line) => progressTracker(OPERATION_STAGES.installingComponents.label, 55, line),
            logger,
        );
        if (!mcpResult.success) {
            logger.warn(
                `[Project Creation] AI MCP tools install failed (non-fatal): ${mcpResult.error ?? 'unknown error'}`,
            );
        }
    }

    // Update all component statuses to ready
    for (const [compId] of componentDefinitions) {
        const componentInstance = project.componentInstances?.[compId];
        if (componentInstance) {
            componentInstance.status = 'ready';
            componentInstance.lastUpdated = new Date();
        }
    }

    logger.debug('[Project Creation] Phase 2 complete: All components installed');
}
