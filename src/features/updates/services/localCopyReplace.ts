/**
 * Replace Changed Files (EDS-130): the one path the Updates window's button and the agent's
 * `apply_updates` `replaceLocalChanges` take to replace the changed files in a project's local
 * storefront copy with GitHub's version, then refresh the copy.
 *
 * Nothing is replaced without a yes that named the files: the button asks the SC in a dialog,
 * and the agent's call names them and is confirmed in VS Code. A file not named in the yes, or no
 * longer changed when the replace runs, is never touched (`replaceLocalChanges`). The check is by
 * name: a named file edited again after the yes is still replaced.
 *
 * @module features/updates/services/localCopyReplace
 */

import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import {
    localCopyOutcomeOf,
    type LocalCopyOutcome,
} from '@/features/updates/services/localCopyNote';
import {
    checkLocalStorefront,
    openLocalCopy,
    refreshLocalStorefront,
    replaceLocalChanges,
    type LocalCopy,
} from '@/features/updates/services/localStorefrontRefresh';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';

/** What asking to replace came to. */
export type ReplaceAnswer =
    /** No local copy on disk, or no GitHub sign-in to fetch with. */
    | { kind: 'noCopy' }
    /** No changed file to replace: the copy was refreshed, or is left for another reason. */
    | { kind: 'nothingToReplace'; outcome: LocalCopyOutcome }
    /** The yes named none of the changed files. */
    | { kind: 'declined'; files: string[] }
    | { kind: 'replaced'; outcome: LocalCopyOutcome };

/**
 * Asked with the changed files; answers the ones to replace (none for a no).
 *
 * @param files - the changed files, repository-relative
 */
export type AskToReplace = (files: string[]) => Promise<readonly string[]>;

async function localCopyFor(project: Project, ctx: UpdateContext): Promise<LocalCopy | undefined> {
    const token = (await getGitHubServices(ctx.secrets).tokenService.getToken())?.token;
    return token ? openLocalCopy(project, ctx, token) : undefined;
}

/**
 * How the project's local copy stands, changing nothing in it: undefined when it would refresh
 * cleanly or there is none, else the note and the changed files, as the Updates window says them.
 */
export async function checkProjectLocalCopy(
    project: Project,
    ctx: UpdateContext,
): Promise<LocalCopyOutcome | undefined> {
    const copy = await localCopyFor(project, ctx);
    const left = copy ? await checkLocalStorefront(copy.git, copy) : undefined;
    return left ? localCopyOutcomeOf(left) : undefined;
}

/**
 * Ask, then replace the changed files the answer names with GitHub's version and refresh the copy.
 *
 * @param ask - asked only when there are changed files to replace
 */
export async function replaceProjectLocalChanges(
    project: Project,
    ctx: UpdateContext,
    ask: AskToReplace,
): Promise<ReplaceAnswer> {
    const copy = await localCopyFor(project, ctx);
    if (!copy) return { kind: 'noCopy' };
    const left = await checkLocalStorefront(copy.git, copy);
    const files = left?.kind === 'left' ? (left.files ?? []) : [];
    if (files.length === 0) {
        // Nothing of the SC's at stake: what the update's own refresh would have done.
        return {
            kind: 'nothingToReplace',
            outcome: localCopyOutcomeOf(left ?? (await refreshLocalStorefront(copy.git, copy))),
        };
    }
    const yes = (await ask(files)).filter((file) => files.includes(file));
    if (yes.length === 0) return { kind: 'declined', files };
    const outcome = await replaceLocalChanges(copy.git, copy, yes);
    ctx.logger.info(
        `[Updates] Replaced ${yes.join(', ')} in the local storefront copy of ${project.name} with GitHub's version`,
    );
    return { kind: 'replaced', outcome: localCopyOutcomeOf(outcome) };
}
