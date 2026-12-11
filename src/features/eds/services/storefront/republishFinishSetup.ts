/**
 * What the full republish (`storefrontContentRepublishService`) does with the project's Finish
 * Setup step Republish the Code (PL-101): checks it once the run has succeeded, and says on the
 * run's result when the settings it published did not reach the live site.
 *
 * Moved out of the republish service, which sits at its size limit.
 *
 * @module features/eds/services/storefront/republishFinishSetup
 */

import { REPUBLISH_CODE_STEP } from './finishSetupStepIds';
import { fetchServedConfigJson } from './servedStorefrontConfig';
import { plain, type PlainText } from '@/core/utils/plainText';
import { checkCodeStep, type CodeStepReads } from '@/features/dashboard/services/finishSetupChecks';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';

/** What the check and the save need from the republish's parameters. */
interface RecheckParams {
    project: Project;
    githubFiles: CodeStepReads;
    persist: (project: Project) => Promise<void>;
    logger: Logger;
}

/** The run's sentence when the settings did not reach the live site. */
export const SETTINGS_NOT_REPUBLISHED = plain(
    "The storefront's settings (config.json) did not reach the live site, so it still serves the previous ones. Finish Setup keeps Republish the Storefront open until they do.",
);

/**
 * After a republish that succeeded: check the project's Finish Setup step "Republish the Code",
 * so it turns done when the site serves its files and any settings it names (PL-101). Here, not
 * at each door, so the button and the agent's `republish` both leave the step as the site is
 * (PL-104 fix 10). Never throws: the republish has succeeded whatever this finds.
 */
export async function recheckCodeStep(params: RecheckParams): Promise<void> {
    const { project, githubFiles, persist, logger } = params;
    try {
        const servedConfig = (owner: string, repo: string) =>
            fetchServedConfigJson(owner, repo, logger);
        const checked = await checkCodeStep(project, githubFiles, { servedConfig, logger });
        if (!checked) return;
        project.finishSetup = checked.finishSetup;
        await persist(project);
    } catch (error) {
        logger.warn(`[Republish] Could not check the code step: ${(error as Error).message}`);
    }
}

/**
 * The run's settings sentence, read from the step once it is checked: present when the settings
 * publish did not land (`republishStorefrontConfig` writes the settings part then) and the check
 * did not find the live site serving them anyway; absent otherwise, and for a project that is
 * not a storefront.
 */
export function settingsLeftOf(project: Project): { settings?: PlainText } {
    const record = project.finishSetup?.[REPUBLISH_CODE_STEP];
    return record?.settings && record.state !== 'done'
        ? { settings: SETTINGS_NOT_REPUBLISHED }
        : {};
}
