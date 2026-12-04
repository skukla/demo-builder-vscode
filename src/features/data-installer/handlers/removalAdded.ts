/**
 * What an uninstall does about the SC's own things that keep part of the datapack in the store (DI-40): finds
 * them, reads only (`removalHolders.ts`), and gets an answer before anything is removed. Beside
 * `removalChanges.ts`, which does the same for the SC's changes to what the datapack made.
 *
 * **Nothing is deleted on an answer nobody was shown a list for.** The last list handed to a window, and the last
 * handed to an agent, are kept (`shownHolders.ts`), and `remove` agrees to that list and nothing else, for the
 * project and datapack it was of. Otherwise `remove` is no answer and the list is the reply. The engine then
 * checks the list against the store again.
 *
 * Nothing found, nothing asked. A list that could not be made (Commerce did not answer, another project's
 * install record is unreadable) offers nothing, and the uninstall keeps what it must and says so, as before.
 * Another version of the same datapack takes on what stays, so nothing is asked before one.
 *
 * @module features/data-installer/handlers/removalAdded
 */

import {
    KEEP_THESE,
    REMOVE_EVERYTHING,
    REMOVE_EVERYTHING_QUESTION,
    answerAdded,
    holderLine,
    holdersLead,
} from '../holderWords';
import type { RemovalHolder } from '../removalChanges';
import {
    type InstallRecord,
    nodeRecordFiles,
    readProjectRecords,
} from '../services/demoBuilderEngine/installRecord';
import {
    leftoverRecords,
    leftoversOf,
    readRemovalRecord,
    removalWebsites,
} from '../services/demoBuilderEngine/installRecordUpdate';
import { findHolders, membersOf } from '../services/demoDataWipe/removalHolders';
import { deriveImportInstance } from '../services/importInstance';
import type { HeldBy } from '../services/importRequest';
import { onAnotherInstance } from '../services/instanceKey';
import { type HoldersReader, type ShownHolders, handOut, handedTo } from '../services/shownHolders';
import { heldDisplayName } from './libraryWriter';
import { openProjectStore } from './storeChangesHandlers';
import { currentCallTag } from '@/core/logging/callTagContext';
import { loadOtherProjects } from '@/core/state/otherProjects';
import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { askDuringOperation, type Question, questionHasWindow } from '@/core/vscode/operationPrompt';
import { resolveInstallTarget } from '@/features/data-installer/installTarget';
import type { Project } from '@/types/base';
import type { DatapackId } from '@/types/datapack';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/** Every agent tool call carries a tag; a window's request has none. */
const readerNow = (): HoldersReader => (currentCallTag() === undefined ? 'window' : 'agent');

/** What the window is shown, which its Remove Everything then agrees to. */
export async function showAdded(
    context: HandlerContext,
    project: Project,
    pack: DatapackId,
    next?: DatapackId,
): Promise<RemovalHolder[]> {
    const list = await readAdded(context, project, pack, next);
    handOut(readerNow(), project.path, list);
    return list.holders;
}

/** Every other project's records in this Commerce instance: what they list is not this uninstall's to offer. */
async function othersRecords(
    context: HandlerContext,
    project: Project,
    instance: string | undefined,
): Promise<InstallRecord[]> {
    const others = await loadOtherProjects(context, project.path);
    const read = await Promise.all(
        others.map((other) => readProjectRecords(nodeRecordFiles, other.path)),
    );
    return read.flat().filter((record) => !onAnotherInstance(record.instance, instance));
}

/**
 * What of the SC's keeps part of this datapack in the store. Writes nothing.
 *
 * @param next - the different datapack installed right after, when one is
 */
async function readAdded(
    context: HandlerContext,
    project: Project,
    pack: DatapackId,
    next?: DatapackId,
): Promise<ShownHolders> {
    const nothing: ShownHolders = { pack, holders: [], agreed: [] };
    const instance = deriveImportInstance(project.componentConfigs);
    try {
        const which = leftoversOf(project, next);
        const record = await readRemovalRecord(nodeRecordFiles, project.path, pack, which);
        const leftovers = await leftoverRecords(nodeRecordFiles, project.path, pack, which);
        const own = resolveInstallTarget(project)?.websiteCode;
        const websites = record ? removalWebsites([record, ...leftovers], own) : [];
        if (!record || websites.length === 0) return nothing;
        const store = await openProjectStore(context, 'reuse');
        const commerce = 'response' in store ? undefined : await store.deps.commerce();
        if (!commerce || 'refusal' in commerce) return nothing;
        const others = await othersRecords(context, project, instance);
        const log = (line: string): void => context.debugLogger.debug(line);
        const found = await findHolders(commerce.get, { record, websites, others, log });
        return { pack, holders: found.shown, agreed: membersOf(found.families) };
    } catch (error) {
        context.logger.warn(
            `[Data Installer] What keeps part of ${pack.name} in the store could not be read, so nothing is offered: ${error instanceof Error ? error.message : String(error)}`,
        );
        return nothing;
    }
}

/** What to do about them: agreed to, kept, or who to ask. */
export interface AddedRequest {
    pack: DatapackId;
    /** The caller's answer; anything else is none. */
    answer?: unknown;
    next?: DatapackId;
}

/** The most an agent's sentence names; its data has them all. */
const IN_SENTENCE = 10;

/** No answer, and something to ask: name each, and remove nothing. */
function askFor(datapack: string, holders: readonly RemovalHolder[]): HandlerResponse {
    const lines = holders.map(holderLine);
    const more =
        lines.length > IN_SENTENCE
            ? plainLine`, and ${lines.length - IN_SENTENCE} more`
            : plain('');
    return {
        success: false,
        error: plainLine`${holdersLead(datapack, holders.length)} ${plainList(lines.slice(0, IN_SENTENCE))}${more}. Nothing was uninstalled.`,
        // How to answer: words only an agent reads.
        agentDetail: answerAdded('data.added', 'added'),
        code: ErrorCode.ADDED_NEED_ANSWER,
        data: { added: lines },
    };
}

/**
 * Settle them before an uninstall whose caller answers up front (the Datapacks screen's window, the agent tools).
 *
 * @returns what was agreed to, if anything, or the response to answer instead: nothing was removed
 */
export async function settleAdded(
    context: HandlerContext,
    project: Project | undefined,
    request: AddedRequest,
): Promise<{ agreed?: HeldBy[] } | { response: HandlerResponse }> {
    const { pack, answer, next } = request;
    if (!project || answer === 'keep') return {};
    const handed = answer === 'remove' ? handedTo(readerNow(), project.path, pack) : undefined;
    if (handed) return { agreed: handed.agreed };
    const list = await readAdded(context, project, pack, next);
    // A window shows this reply as a failure, not as the question: its Retry must not agree to it.
    if (readerNow() === 'agent') handOut('agent', project.path, list);
    return list.holders.length === 0
        ? {}
        : { response: askFor(await heldDisplayName(context, { ...pack }), list.holders) };
}

/** The most a VS Code dialog names: it cannot scroll, and nothing is deleted that it did not name. */
const IN_DIALOG = 15;

/**
 * Ask the person, where the work is already talking to them: its window, else VS Code's dialog.
 *
 * @returns what they agreed to; `canceled` when they closed it: nothing is uninstalled
 */
export async function askAboutAdded(
    context: HandlerContext,
    project: Project,
    request: Omit<AddedRequest, 'answer'>,
): Promise<{ agreed?: HeldBy[] } | { canceled: PlainText }> {
    const { pack, next } = request;
    const { holders, agreed } = await readAdded(context, project, pack, next);
    if (holders.length === 0) return {};
    const name = await heldDisplayName(context, { ...pack });
    const fits = questionHasWindow() || holders.length <= IN_DIALOG;
    const question: Question = fits
        ? {
              title: REMOVE_EVERYTHING_QUESTION,
              message: holdersLead(name, holders.length),
              items: holders.map(holderLine),
              destructive: true,
          }
        : {
              title: plainLine`Part of ${plainName(name)} Will Stay`,
              message: plainLine`${holders.length} things you added keep it in Commerce. To see and remove them, uninstall ${plainName(name)} on the Datapacks screen.`,
              items: [],
          };
    // A dialog and a progress window draw their own Cancel; the projects window draws this one.
    const answers = [...(fits ? [REMOVE_EVERYTHING] : []), KEEP_THESE, 'Cancel'];
    const chosen = await askDuringOperation(question, ...answers);
    if (chosen === KEEP_THESE) return {};
    if (chosen !== REMOVE_EVERYTHING) return { canceled: plain('You canceled the uninstall.') };
    return { agreed };
}
