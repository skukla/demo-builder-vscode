/**
 * `Demo Builder: Repair Site Configuration`.
 *
 * The retry that did not exist. When the Configuration Service refuses the
 * overlay registration, the storefront ships without product detail pages, and
 * until now the only routes back were a full setup run or a destructive reset —
 * `Sync Storefront` never touched the Configuration Service (verified:
 * `registerConfigurationService` had one caller, `storefrontSetupPhase3`). So
 * the natural sequence "get the grant, then finish the job" had no in-app path,
 * and `Manage Site Access` closed by telling people to Republish, which could
 * not have worked.
 *
 * Two steps, in the order that makes the fix visible:
 *
 * 1. re-register the site config ({@link repairSiteConfigForProject}) — the write that failed;
 * 2. republish, the same `republishStorefrontConfig` the Configure command runs
 *    on save, so the change reaches the live storefront instead of sitting in a
 *    config nobody has re-read.
 *
 * Step 2 runs ONLY after step 1 reports `repaired`. Republishing on top of a
 * refused registration would burn a minute of writes and change nothing.
 *
 * @module commands/repairSiteConfiguration
 */

import * as vscode from 'vscode';
import { NO_PROJECT_LOADED } from './commandRefusals';
import { BaseCommand } from '@/core/base/baseCommand';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { ensureDaLiveAuth } from '@/features/eds/handlers/daLive/daLiveAuthGuard';
import { lostGrantsMessage } from '@/features/eds/services/configService/lostGrantsMessage';
import { repairSiteConfigForProject } from '@/features/eds/services/configService/repairSiteConfigForProject';
import type { RepairSiteConfigResult } from '@/features/eds/services/configService/repairSiteConfigHeadless';
import { republishStorefrontConfig } from '@/features/eds/services/storefront/storefrontRepublishService';
import type { Project } from '@/types/base';
import type { StateManager } from '@/types/state';

export class RepairSiteConfigurationCommand extends BaseCommand {
    public async execute(projectPath?: unknown): Promise<void> {
        // The project a screen named, else the current one (AI-15).
        const state = this.stateFor(projectPath);
        const project = await state.getCurrentProject();
        if (!project) {
            await this.showWarning(NO_PROJECT_LOADED);
            return;
        }

        const result = await this.runRepair(project, state);
        if (!result) return;

        // BEFORE the failure branch. A failed repair can still have destroyed the
        // admin list — the restore is attempted even when the re-register fails —
        // and reporting only "refused the write" buried the unrecoverable half.
        if (result.lostGrants?.length) {
            const done = result.status === 'repaired'
                ? plain('The site configuration was updated')
                : plain('The old site configuration was removed');
            await this.showWarning(lostGrantsMessage(result.lostGrants, done));
        }

        if (result.status !== 'repaired') {
            await this.reportFailure(result);
            return;
        }

        // Say the unverified case out loud rather than folding it into success.
        if (!result.verified) {
            await this.showWarning(
                plainLine`Site configuration written for ${plainName(result.site ?? '')}, but the overlay did not read back. Product pages may still not load.`,
            );
        }

        await this.republish(project, state);
    }

    /**
     * Step 1 — the write that failed, retried.
     *
     * The dependency assembly lives in `repairSiteConfigForProject` so the MCP
     * tool shares it rather than rebuilding it; all this adds is the progress
     * notification, which is the only part an agent must not get.
     */
    private async runRepair(project: Project, state: StateManager): Promise<RepairSiteConfigResult | undefined> {
        return vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Repairing Site Configuration',
                cancellable: false,
            },
            // Each half names its step, as the same job is named everywhere else
            // (progress vocabulary slice 3, owner 2026-10-16), under one title. A
            // notification shows one line, so the work's own lines stay out of it.
            (progress) => {
                progress.report({ message: OPERATION_STAGES.updatingSiteConfig.label });
                return repairSiteConfigForProject(project, this.context, this.logger, (p) =>
                    state.saveProject(p),
                );
            },
        );
    }

    /**
     * Step 2 — the same republish the Configure command runs on save.
     *
     * Registration writes a routing rule; without this the live storefront keeps
     * serving what it last published.
     */
    private async republish(project: Project, state: StateManager): Promise<void> {
        const result = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Repairing Site Configuration',
                cancellable: false,
            },
            (progress) => {
                progress.report({ message: OPERATION_STAGES.publishingSettings.label });
                return republishStorefrontConfig({
                    persist: (p) => state.saveProject(p),
                    project,
                    secrets: this.context.secrets,
                    logger: this.logger,
                    // A palette command has a person there: the CDN publish needs the
                    // DA.live session, so ask for it as the Configure save does (PL-104 fix 11).
                    ensureDaLiveSession: () =>
                        ensureDaLiveAuth({ context: this.context, logger: this.logger }, '[Repair Site Configuration]'),
                });
            },
        );

        // Pushed to GitHub, but the CDN did not take it: the storefront is not current.
        if (result.success && result.cdnError) {
            await this.showWarning(
                plainLine`Site configuration was repaired, but the live storefront still serves the previous settings: ${result.cdnError}`,
            );
            return;
        }
        if (result.success) {
            await state.saveProject(project);
            await this.showSuccessMessage('Site configuration repaired and storefront republished');
            return;
        }
        await this.showWarning(
            result.error
                ? plainLine`Site configuration was repaired, but the republish failed: ${result.error}`
                : plain('Site configuration was repaired, but the republish failed.'),
        );
    }

    /**
     * A refusal is not retryable by the person who hit it, so the only useful
     * thing to offer is the route to someone who can grant the role.
     */
    private async reportFailure(result: RepairSiteConfigResult): Promise<void> {
        if (result.status === 'invalid') {
            await this.showWarning(
                plain('This project has no Edge Delivery storefront, so it has no site configuration to repair.'),
            );
            return;
        }

        if (result.status !== 'not_authorized') {
            if (result.agentDetail) {
                this.logger.error(`[Repair Site Configuration] ${result.agentDetail}`);
            }
            await this.showWarning(
                result.error
                    ? plainLine`Could not repair the site configuration: ${result.error}`
                    : plain('Could not repair the site configuration.'),
            );
            return;
        }

        const choice = await showPlainWarning(
            plainLine`You hold no admin role on ${plainName(result.site ?? '')}, so the site configuration cannot be repaired from here. Someone who holds it must grant you access first.`,
            'Manage Site Access',
            'Close',
        );
        // Manage Site Access holds the whole route: who can grant it, the Code
        // Sync app when nobody is visible, and a poll that says whether it landed.
        if (choice === 'Manage Site Access') {
            await vscode.commands.executeCommand('demoBuilder.manageSiteAccess');
        }
    }
}
