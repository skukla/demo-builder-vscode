/**
 * The Updates window's local copy step (EDS-130): its status as each run tells it, and
 * Replace Changed Files under the update it follows.
 *
 * An update that reached GitHub is green; a copy on this computer left as it is says so in a
 * quiet note under it (owner, 2026-12-09). When that is because files there were changed, the
 * button asks first, naming the files, and only then replaces them with GitHub's version and
 * refreshes the copy. A no changes nothing.
 *
 * A boundary (ADR-015): it fetches its services here and hands them in.
 *
 * @module features/updates/handlers/localCopyReplaceHandler
 */

import { updateContextOf } from './handlerUpdateContext';
import { tellScreen as tell } from './updateRowPush';
import { PROJECT_NOT_FOUND } from '@/core/handlers/projectCommandHelper';
import { plain, plainLine, plainLines, plainName, type PlainText } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { localCopyNote, type LocalCopyOutcome } from '@/features/updates/services/localCopyNote';
import { replaceProjectLocalChanges, type ReplaceAnswer } from '@/features/updates/services/localCopyReplace';
import type { Project } from '@/types/base';
import type { HandlerContext, MessageHandler } from '@/types/handlers';
import {
    localCopyRowId,
    type ReplaceLocalChangesRequest,
    type ReplaceLocalChangesResponse,
    type UpdateRowStatus,
} from '@/types/pendingUpdates';

/** The local copy step's status for the screen: running, or done with its note and changed files. */
export function localCopyStatus(projectPath: string, outcome: LocalCopyOutcome): UpdateRowStatus {
    const id = localCopyRowId(projectPath);
    if (outcome.state === 'running') return { id, state: 'running' };
    return {
        id,
        state: 'done',
        ...(outcome.note ? { message: outcome.note } : {}),
        ...(outcome.changedFiles?.length ? { changedFiles: outcome.changedFiles } : {}),
    };
}

const NO_COPY = plain(
    "Demo Builder couldn't open the storefront's copy on this computer. Check that you are signed in to GitHub.",
);

/** The dialog's button, singular or plural as the files are. */
function replaceButton(count: number): string {
    return count === 1 ? 'Replace File' : 'Replace Files';
}

/** The question before anything is replaced: its title names how many, its detail names each. */
async function askToReplace(files: string[]): Promise<boolean> {
    const one = files.length === 1;
    const title = one
        ? plain("Replace the changed file with GitHub's version?")
        : plainLine`Replace ${files.length} changed files with GitHub's version?`;
    const lost = one
        ? plain(
              'The change made to it on this computer will be lost. The storefront on GitHub stays as it is.',
          )
        : plain(
              'The changes made to them on this computer will be lost. The storefront on GitHub stays as it is.',
          );
    const detail: PlainText = plainLines([...files.map(plainName), lost], '\n');
    const button = replaceButton(files.length);
    return (await showPlainWarning(title, { modal: true, detail }, button)) === button;
}

type Failed = { kind: 'failed' };

/**
 * Ask, then replace. A git step that throws (a timeout) still ends the row a yes set running, with
 * the note that says Demo Builder couldn't tell what went wrong.
 */
async function replaceAsking(
    context: HandlerContext,
    project: Project,
    rowPath: string,
): Promise<ReplaceAnswer | Failed> {
    let running = false;
    try {
        return await replaceProjectLocalChanges(project, updateContextOf(context), async (files) => {
            if (!(await askToReplace(files))) return [];
            running = true;
            void tell(context, localCopyStatus(rowPath, { state: 'running' }));
            return files;
        });
    } catch (error) {
        context.logger.warn(`[Updates] Replace Changed Files failed: ${(error as Error).message}`);
        const note = localCopyNote(undefined);
        if (running) await tell(context, localCopyStatus(rowPath, { state: 'done', note }));
        return { kind: 'failed' };
    }
}

/**
 * `replaceLocalChanges`: Replace Changed Files under an update whose local copy was left because
 * files there were changed. Asks first; on a yes, the step runs again and ends with its new status.
 */
export const handleReplaceLocalChanges: MessageHandler<
    ReplaceLocalChangesRequest,
    ReplaceLocalChangesResponse
> = async (context, payload) => {
    const projectPath = typeof payload?.projectPath === 'string' ? payload.projectPath : '';
    const project = projectPath
        ? await context.stateManager.loadProjectFromPath(projectPath)
        : null;
    if (!project) return { success: false, error: PROJECT_NOT_FOUND };
    const answer = await replaceAsking(context, project, projectPath);
    if (answer.kind === 'failed') return { success: false, error: localCopyNote(undefined) };
    if (answer.kind === 'noCopy') {
        // The button has no line of its own to say it in, so it is said where the SC is looking.
        void showPlainWarning(NO_COPY);
        return { success: false, error: NO_COPY };
    }
    if (answer.kind === 'declined') return { success: true, data: { replaced: false } };
    await tell(context, localCopyStatus(projectPath, answer.outcome));
    return { success: true, data: { replaced: answer.kind === 'replaced' } };
};
