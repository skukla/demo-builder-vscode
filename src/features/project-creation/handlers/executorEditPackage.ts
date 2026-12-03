/**
 * Project Creation — an Edit that changes the package on an Edge Delivery
 * storefront, the stack and backend staying the same (PL-75).
 *
 * The rebuild reinstalled every component and ran storefront setup again. Now
 * Finish records the package's choices on the project (the package, its settings
 * through Configure's own staging, add-ons and block libraries), writes the
 * settings files, and runs the dashboard's own Reset (`resetEdsProjectWithUI`) onto
 * the new package, with its question asked before anything in the Edit ran. Reset
 * builds the storefront from the project as it is then, so it runs last.
 *
 * @module features/project-creation/handlers/executorEditPackage
 */

import { EDIT_CANCELLED } from './creationStop';
import type { ProgressTracker } from './shared';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { PlainError, plain, plainLine, type PlainText } from '@/core/utils/plainText';
import { componentRegistryFrom } from '@/features/components/services/componentRegistryAccess';
import { diffConfigs } from '@/features/dashboard/services/configureConfigChanges';
import { stageSettingsChange } from '@/features/dashboard/services/projectSettingsChange';
import { resetEdsProjectWithUI } from '@/features/eds/services/reset/edsResetUI';
import { resetCaveats } from '@/features/eds/services/reset/resetCaveats';
import type { MeshChanges } from '@/features/mesh/services/types';
import { regenerateProjectEnvFiles } from '@/features/project-creation/helpers/envFileRegeneration';
import { generateAIContextFiles } from '@/features/project-creation/services/aiBundle/aiBundleService';
import { isPackageChange } from '@/features/project-creation/ui/wizard/editChanges';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

/** Asks before the storefront is reset onto the new package. True to go ahead. */
export type AskResetStorefront = (project: Project) => Promise<boolean>;

/** Whether this Edit resets the storefront, decided before anything runs. */
export interface PackagePlan {
    resets: boolean;
}

/** What the reset finished around: warnings for what it did not do, notes for what it kept on purpose. */
export interface PackageChangeEnding {
    warnings: PlainText[];
    notes: PlainText[];
}

/**
 * The reset that follows redeploys the mesh, so the settings staging need not
 * judge it: nothing is left out of date.
 */
const MESH_REDEPLOYED_BY_RESET: MeshChanges = {
    hasChanges: false,
    envVarsChanged: false,
    sourceFilesChanged: false,
    changedEnvVars: [],
};

/**
 * Ask, before anything runs, whether to reset the storefront onto the new package.
 *
 * @throws when the SC declines
 */
export async function planPackageChange(
    project: Project,
    changes: readonly string[],
    ask: AskResetStorefront,
): Promise<PackagePlan> {
    if (!isPackageChange(changes)) return { resets: false };
    if (!(await ask(project))) throw new PlainError(EDIT_CANCELLED);
    return { resets: true };
}

/**
 * Record the package's choices, write the settings files, then reset the
 * storefront onto it and refresh the AI files that name the package.
 *
 * @returns what the reset finished around, as the batch reset splits it (owner walk Q6): what it
 *   should have done and did not is a warning (`resetCaveats`); content kept on purpose, when the
 *   demo's pages could not be reached, is a note
 * @throws when the reset does not finish
 */
export async function applyPackageChange(
    context: HandlerContext,
    project: Project,
    config: ProjectCreationConfig,
    plan: PackagePlan,
    progressTracker: ProgressTracker,
): Promise<PackageChangeEnding> {
    if (!plan.resets) return { warnings: [], notes: [] };
    project.selectedPackage = config.selectedPackage;
    // The added demo wins over the package wherever a storefront is resolved, so
    // it must follow the choice, cleared included (the rebuild could never clear it).
    project.demo = config.demo;
    project.selectedAddons = config.selectedAddons;
    project.selectedBlockLibraries = config.selectedBlockLibraries;
    project.customBlockLibraries = config.customBlockLibraries;
    await stageSettingsChange(project, diffConfigs(project.componentConfigs ?? {}, config.componentConfigs ?? {}), {
        secrets: context.context.secrets,
        detectMeshChanges: async () => MESH_REDEPLOYED_BY_RESET,
        log: (line) => context.logger.info(`[Project Edit] ${line}`),
        warn: (line) => context.logger.warn(`[Project Edit] ${line}`),
    });
    const registry = await componentRegistryFrom(context).loadRegistry();
    await regenerateProjectEnvFiles(project, registry, context.logger, context.context.secrets);
    await context.stateManager.saveProject(project);

    const reset = await resetEdsProjectWithUI({
        project,
        context,
        logPrefix: '[Project Edit]',
        meshDeps: {
            commandManager: ServiceLocator.getCommandExecutor(),
            authManager: ServiceLocator.getAuthenticationService(),
        },
        // Reset's steps with Reset's count: the creation screen shows "(4 of 11)" as the
        // dashboard's progress modal does.
        withinEdit: {
            report: (stage, step, position) => progressTracker(stage, 80, step, position),
        },
    });
    if (reset.cancelled) {
        throw new PlainError(plain('Storefront reset cancelled by user. The new package is saved; use Reset to finish.'));
    }
    if (!reset.success) {
        const failed = plain('The storefront reset failed. The new package is saved; use Reset to try again.');
        throw new PlainError(
            // The next reset has nothing to say about admins this one lost (EDS-95).
            reset.lostAdmins ? plainLine`${failed} ${reset.lostAdmins}` : failed,
            // Which step stopped, and the raw words: the pause offers Retry by them (`classifyTransience`).
            'The storefront reset failed. The new package is saved; use Reset to try again. ' +
                (`${reset.error ?? ''} ${reset.agentDetail ?? ''}`.trim() || 'No reason given.'),
        );
    }

    // AGENTS.md names the package; a bundle refresh never fails the Edit.
    try {
        await generateAIContextFiles(project.path, project, context.context.extensionPath);
        await context.stateManager.saveProjectConfigOnly(project);
    } catch (error) {
        context.logger.warn(`[Project Edit] AI files not refreshed: ${(error as Error).message}`);
    }
    return { warnings: resetCaveats({ ...reset, contentKept: undefined }), notes: reset.contentKept ? [reset.contentKept] : [] };
}
