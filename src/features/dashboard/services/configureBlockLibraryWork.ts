/**
 * The block library work a Configure save leaves pending (EDS-39), and running it.
 *
 * What is pending is computed from the PROJECT, never from the one save:
 *  - selected and not installed → install (`findUninstalledBlockLibraries`);
 *  - installed and not selected → remove (`findUnselectedInstalledBlockLibraries`).
 * So an SC who answers "Later" is offered the same work by the next save.
 *
 * Running it is two existing cores in a fixed order — removals, then installs.
 * A library unticked in the same save as another is ticked must give up its
 * blocks before the new one is copied in; the other way round the installer
 * skips any block folder the two share and the old library's copy stays.
 *
 * UI-free: it answers the lines to show and the caller shows them, after
 * refreshing the DA.live block list when a block was added or removed
 * (`commands/configureBlockLibraryExecutor.ts`). It writes to GitHub and
 * DA.live, so it runs only after the SC presses the notification's action.
 *
 * @module features/dashboard/services/configureBlockLibraryWork
 */

import { failureSentence } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import type { BlockLibraryEntry } from '@/features/eds/services/blockCollectionHelpers';
import {
    applyBlockLibraryInstall,
    describeInstallOutcome,
    findUninstalledBlockLibraries,
} from '@/features/updates/services/blockLibraryInstall';
import {
    applyBlockLibraryUninstall,
    describeUninstallOutcome,
    findUnselectedInstalledBlockLibraries,
    type BlockLibraryUninstallDeps,
    type BlockLibraryUninstallOutcome,
} from '@/features/updates/services/blockLibraryUninstall';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';

export interface PendingBlockLibraryWork {
    /** Selected, and not in the storefront yet. */
    install: BlockLibraryEntry[];
    /** In the storefront, and no longer selected. */
    remove: InstalledBlockLibrary[];
}

/** What the two cores need: the installer's update context and the remover's collaborators. */
export interface BlockLibraryWorkDeps {
    updateContext: UpdateContext;
    uninstall: BlockLibraryUninstallDeps;
}

/** One line for the SC, and how loudly to say it. */
export interface BlockLibraryWorkLine {
    level: 'info' | 'warning' | 'error';
    text: PlainText;
}

/** What a run did: the lines to show, and whether the storefront repository changed. */
export interface BlockLibraryWorkResult {
    /** One line per library, in the order they ran. */
    lines: BlockLibraryWorkLine[];
    /**
     * At least one block was added or removed, so the DA.live block list no
     * longer matches the storefront until it is refreshed.
     */
    storefrontChanged: boolean;
    /** The blocks the installs added: the only doc pages the DA.live refresh must publish. */
    addedBlockIds: string[];
}

/** The block library work this project has pending. */
export function findPendingBlockLibraryWork(project: Project): PendingBlockLibraryWork {
    return {
        install: findUninstalledBlockLibraries(project),
        remove: findUnselectedInstalledBlockLibraries(project),
    };
}

/** Whether applying storefront changes has any library to add or remove. */
export function hasPendingBlockLibraryWork(project: Project): boolean {
    const { install, remove } = findPendingBlockLibraryWork(project);
    return install.length + remove.length > 0;
}

/**
 * The sentence the apply notification adds so the SC knows which libraries
 * pressing its action will add and remove. Empty when none are pending; starts
 * with a space so it can follow the notification's own sentence.
 */
export function describePendingBlockLibraryWork(project: Project): PlainText {
    const { install, remove } = findPendingBlockLibraryWork(project);
    const names = (libraries: Array<{ name: string }>): PlainText =>
        plainList(libraries.map((library) => plainName(library.name)));
    const parts = [
        ...(install.length > 0 ? [plainLine`add ${names(install)}`] : []),
        ...(remove.length > 0 ? [plainLine`remove ${names(remove)}`] : []),
    ];
    if (parts.length === 0) return plain('');
    // Joined with "; ", which no plainText helper writes: each part is already plain.
    const joined = parts.reduce((all, part) => plainLine`${all}; ${part}`);
    return plainLine` Block libraries: ${joined}.`;
}

function removalLevel(outcome: BlockLibraryUninstallOutcome): BlockLibraryWorkLine['level'] {
    const incomplete =
        outcome.leftBlocks.length + outcome.leftEntries.length > 0 ||
        Boolean(outcome.daLiveError) ||
        Boolean(outcome.unrecorded);
    return incomplete ? 'warning' : 'info';
}

/** Our words for a library that failed, with its cause when known; the caller logs the raw words. */
function failure(verb: PlainText, error: unknown): BlockLibraryWorkLine {
    return { level: 'error', text: failureSentence(plainLine`Failed to ${verb}`, error) };
}

/**
 * Run the project's pending block library work: removals, then installs. One
 * library failing does not stop the others; each answers its own line.
 *
 * @param project - the project (its `installedBlockLibraries` is updated and saved)
 * @param deps - the installer's context and the remover's collaborators
 * @param onProgress - told each stage as it starts, with the library it is on
 * @param pending - only this much of it; all that is pending when left out
 * @returns one line per library, whether any block was added or removed, and which were added
 */
export async function applyPendingBlockLibraryWork(
    project: Project,
    deps: BlockLibraryWorkDeps,
    onProgress?: (stage: string, step: string) => void,
    pending: PendingBlockLibraryWork = findPendingBlockLibraryWork(project),
): Promise<BlockLibraryWorkResult> {
    const { install, remove } = pending;
    const lines: BlockLibraryWorkLine[] = [];
    const addedBlockIds: string[] = [];
    let storefrontChanged = false;

    for (const library of remove) {
        onProgress?.(OPERATION_STAGES.removingBlockLibraries.label, library.name);
        try {
            const outcome = await applyBlockLibraryUninstall({ project, library }, deps.uninstall);
            storefrontChanged ||= outcome.removedBlockIds.length > 0;
            lines.push({
                level: removalLevel(outcome),
                // The progress modal's own screen names the project, so the short form.
                text: describeUninstallOutcome(outcome),
            });
        } catch (error) {
            deps.uninstall.logger.error(`[Configure] Block library removal failed: ${library.name}`, error as Error);
            lines.push(failure(plainLine`remove ${plainName(library.name)}`, error));
        }
    }
    for (const library of install) {
        onProgress?.(OPERATION_STAGES.addingBlockLibraries.label, library.name);
        try {
            const outcome = await applyBlockLibraryInstall({ project, library }, deps.updateContext);
            storefrontChanged ||= outcome.blockIds.length > 0;
            addedBlockIds.push(...outcome.blockIds);
            lines.push({ level: 'info', text: describeInstallOutcome(outcome) });
        } catch (error) {
            deps.updateContext.logger.error(`[Configure] Block library install failed: ${library.name}`, error as Error);
            lines.push(failure(plainLine`install ${plainName(library.name)}`, error));
        }
    }
    return { lines, storefrontChanged, addedBlockIds };
}
