/**
 * What `apply_updates` says about the project's local storefront copy, and its
 * `replaceLocalChanges`: the agent's door to the Updates window's Replace Changed Files (EDS-130).
 *
 * The words are the window's (`localCopyNote`). An update that reached GitHub is applied whatever
 * the copy did; a copy left as it is is a note beside it, with the changed files when that is why.
 * Replacing them goes through the same path as the button (`replaceProjectLocalChanges`), touching
 * only the files the call names, and only on confirm:true, which VS Code asks the user about.
 *
 * @module features/ai/server/applyUpdatesLocalCopy
 */

import { plain } from '@/core/utils/plainText';
import { updateContextOf } from '@/features/updates/handlers/handlerUpdateContext';
import type { LocalCopyOutcome } from '@/features/updates/services/localCopyNote';
import {
    checkProjectLocalCopy,
    replaceProjectLocalChanges,
} from '@/features/updates/services/localCopyReplace';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/** How the agent reads a local copy left as it is. */
export interface LocalCopyReport {
    /** Always false: the copy on this computer was not refreshed. The storefront on GitHub was. */
    refreshed: false;
    /** What the Updates window says under the update, word for word. */
    note: string;
    /** The changed files replaceLocalChanges would replace with GitHub's version. */
    changedFiles?: string[];
    /** What to do about it, for the agent. */
    next?: string;
}

const NEXT =
    'Only if the user agrees to lose the changes made to these files on this computer: call apply_updates ' +
    'with replaceLocalChanges set to these files and confirm:true. The storefront on GitHub is not touched.';

/** A local copy step's end as the agent reads it; undefined when it was refreshed. */
export function localCopyReport(
    outcome: LocalCopyOutcome | undefined,
): LocalCopyReport | undefined {
    if (!outcome || outcome.state !== 'done' || !outcome.note) return undefined;
    const files = outcome.changedFiles ?? [];
    return {
        refreshed: false,
        note: outcome.note,
        ...(files.length > 0 ? { changedFiles: files, next: NEXT } : {}),
    };
}

/** The project's local copy as a check reads it, changing nothing: present only when it is left. */
export async function localCopyCheck(
    project: Project,
    ctx: HandlerContext,
): Promise<{ localCopy?: LocalCopyReport }> {
    try {
        const report = localCopyReport(await checkProjectLocalCopy(project, updateContextOf(ctx)));
        return report ? { localCopy: report } : {};
    } catch (error) {
        ctx.logger.warn(
            `[apply_updates] Could not check the local storefront copy: ${(error as Error).message}`,
        );
        return {};
    }
}

/**
 * `replaceLocalChanges`: without confirm, what would be replaced; with it, replace the named files
 * that are still changed with GitHub's version and refresh the copy.
 *
 * @param files - the files the call names, as `localCopy.changedFiles` listed them
 */
export async function replaceLocalChangesCall(
    project: Project,
    ctx: HandlerContext,
    files: readonly string[],
    confirm: boolean,
): Promise<Record<string, unknown>> {
    if (!confirm) {
        return {
            ...(await localCopyCheck(project, ctx)),
            message: plain(
                'Nothing was replaced. Call again with confirm:true to replace the files in localCopy.changedFiles.',
            ),
        };
    }
    const answer = await replaceProjectLocalChanges(
        project,
        updateContextOf(ctx),
        async () => files,
    );
    if (answer.kind === 'noCopy') {
        return {
            success: false,
            error: plain('The project has no local storefront copy, or GitHub is not signed in.'),
        };
    }
    if (answer.kind === 'declined') {
        return {
            success: false,
            replaced: false,
            changedFiles: answer.files,
            error: plain(
                'None of the files named is a changed file in the local copy; changedFiles lists the ones that are.',
            ),
        };
    }
    const report = localCopyReport(answer.outcome);
    return {
        success: true,
        replaced: answer.kind === 'replaced',
        ...(report ? { localCopy: report } : { localCopy: { refreshed: true } }),
    };
}
