/**
 * The questions an update run asks the SC, in the Updates modal's progress window (PL-80).
 *
 * The picker asked them as notifications beside the run; here they pause the run in the
 * window the SC is watching (`askDuringOperation`). The wording is the picker's.
 *
 * @module features/updates/handlers/updateQuestionsInModal
 */

import { FIX_WITH_AI } from '@/core/utils/fixWithAi';
import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { agentConsentRequired } from '@/core/vscode/agentConsentSetting';
import { askDuringOperation } from '@/core/vscode/operationPrompt';
import { whenItGoesLiveSentence } from '@/features/updates/services/updateApplyResult';
import type { UpdateQuestions } from '@/features/updates/services/updateApplyService';
import type { ClashAnswer, ClashQuestion, UnfinishedAnswer } from '@/features/updates/services/updateClash';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';
import { projectsOf, selectionsWhere } from '@/features/updates/services/updateSelectionsByProject';
import type { Project } from '@/types/base';

const LEAVE_IT = 'Leave It As It Is';
const USE_THE_UPDATE = 'Use Update';
const KEEP_FOR_LATER = 'Keep It for Later';
const DROP_THE_FIX = 'Drop the Fix';
const REPLACE_BLOCKS = plain('Replace Blocks');
const KEEP_BLOCKS = plain('Keep My Blocks');
const STOP_AND_UPDATE = 'Stop and Update';
const SKIP = 'Skip';

/** The two questions the shared apply asks, asked in the modal. */
export const questionsInModal: UpdateQuestions = {
    async onClash(project: Project, { canReset }: ClashQuestion): Promise<ClashAnswer> {
        // The owner's words (2026-10-24): no file names, the AI is handed those. The project
        // is named for the notification this falls back to.
        const first = plainLine`This update changes something that was already edited in ${plainName(getProjectDisplayName(project))}'s storefront. Use AI to keep both changes. ${whenItGoesLiveSentence(agentConsentRequired())}`;
        const message = canReset ? plainLine`${first}\nOr use the update and drop those edits.` : first;
        const answer = await askDuringOperation(
            { title: plain('The update clashes with your edits'), message, underRow: true },
            FIX_WITH_AI,
            LEAVE_IT,
            ...(canReset ? [USE_THE_UPDATE] : []),
        );
        if (answer === FIX_WITH_AI) return 'fix';
        return answer === USE_THE_UPDATE && canReset ? 'reset' : 'leave';
    },
    async onUnfinished(project: Project, _reason: string): Promise<UnfinishedAnswer> {
        // The reason is the AI's to act on, not the SC's (owner, 2026-10-24).
        const message = plainLine`The AI didn't finish fixing ${plainName(getProjectDisplayName(project))}'s storefront. You can have it keep going, pick it up later from Check for Updates, or drop it and skip this update.`;
        const answer = await askDuringOperation(
            { title: plain('The fix is not finished'), message, underRow: true },
            FIX_WITH_AI,
            KEEP_FOR_LATER,
            DROP_THE_FIX,
        );
        if (answer === FIX_WITH_AI) return 'fix';
        return answer === DROP_THE_FIX ? 'leave' : 'later';
    },
    async replaceLibraryBlocks(_libraryName: string, _project: Project): Promise<boolean> {
        // Asked under the library's own row, beneath its project, so it names neither:
        // it says what each answer does (owner, 2026-10-21).
        const answer = await askDuringOperation(
            {
                title: plain('Replace the Blocks?'),
                message: plainLine`"${REPLACE_BLOCKS}" puts in the new versions. A block or brand file you edited stays as it is. "${KEEP_BLOCKS}" leaves them all as they are.`,
                underRow: true,
            },
            REPLACE_BLOCKS,
            KEEP_BLOCKS,
        );
        return answer === REPLACE_BLOCKS;
    },
    aiAsksFirst: agentConsentRequired,
};

/** What the running-demo question leaves to apply, and the sentences for what it left out. */
interface StoppedForUpdate {
    selections: UpdateSelections;
    skipped: string[];
}

/**
 * A project whose demo is running cannot be updated under it (files are locked). Ask,
 * per running project, whether to stop it; a "Skip" leaves that project's updates out.
 *
 * @param selections - what the SC ticked
 * @param currentProjectPath - only the open project's demo can be stopped from here
 * @param stopDemo - stops the open project's demo
 * @returns the selection to apply, and a sentence per project left out
 */
export async function stopRunningDemos(
    selections: UpdateSelections,
    currentProjectPath: string | undefined,
    stopDemo: () => PromiseLike<unknown>,
): Promise<StoppedForUpdate> {
    const skipped: string[] = [];
    const leftOut = new Set<string>();
    for (const project of projectsOf(selections).filter((p) => p.status === 'running')) {
        const name = getProjectDisplayName(project);
        const answer = await askDuringOperation(
            { title: plain('Stop the Demo to Update It?'), message: plainLine`${plainName(name)} is running. Stop it to update it?`, underRow: true },
            STOP_AND_UPDATE,
            SKIP,
        );
        if (answer !== STOP_AND_UPDATE) {
            leftOut.add(project.path);
            skipped.push(`${name}: not updated, because its demo is running.`);
        } else if (project.path === currentProjectPath) {
            await stopDemo();
            await sleep(TIMEOUTS.DEMO_STOP_WAIT);
        }
    }
    const selected = leftOut.size === 0 ? selections : selectionsWhere(selections, (p) => !leftOut.has(p.path));
    return { selections: selected, skipped };
}
