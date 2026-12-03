/**
 * A block library update for one project: which blocks it would replace, and the words for what it
 * did (EDS-91). The update check and the apply read the same plan, so a library is offered for a
 * block only when applying it would replace that block.
 *
 * @module features/updates/services/blockLibraryPlan
 */

import type * as vscode from 'vscode';
import { COMPONENT_IDS } from '@/core/constants';
import { plain, PlainError, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import {
    describeUpdateLeftOut,
    type RemovedByHandEntry,
} from '@/features/eds/services/addedEntriesRecord';
import { describeLeftBlock, type LeftBlock } from '@/features/eds/services/blockLibraryRemoval';
import {
    planBlockReplacements,
    type BlockReplacementPlan,
} from '@/features/eds/services/blockLibraryReplace';
import { GitHubFileOperations } from '@/features/eds/services/github/githubFileOperations';
import { readShippedPatches } from '@/features/eds/services/patches/shippedPatchLedger';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { Logger } from '@/types/logger';

/** What reading GitHub for a project takes. */
interface PlanContext {
    secrets: vscode.SecretStorage;
    logger: Logger;
}

/** What a block library update did to one project's storefront. */
export interface LibraryUpdateOutcome {
    /** Block folders left out because the SC had deleted them (EDS-36). */
    removedByHand: RemovedByHandEntry[];
    /** Blocks that got their new version. */
    replaced: string[];
    /** Blocks left as they are: the SC changed them, or they could not be compared. */
    left: LeftBlock[];
}

/** An update that wrote nothing. */
export const NOTHING_UPDATED: LibraryUpdateOutcome = { removedByHand: [], replaced: [], left: [] };

/** The project's storefront repository, or undefined when it has none. */
export function storefrontRepoOf(
    project: Project,
): { destOwner: string; destRepo: string } | undefined {
    const githubRepo =
        project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata?.githubRepo;
    if (typeof githubRepo !== 'string' || !githubRepo.includes('/')) return undefined;
    const [destOwner, destRepo] = githubRepo.split('/');
    return { destOwner, destRepo };
}

/**
 * GitHub's file operations with the signed-in account. The SHARED token service: its validation
 * cache is per-instance, so a fresh one would re-validate against GitHub.
 */
export function storefrontFileOps({ secrets, logger }: PlanContext): GitHubFileOperations {
    return new GitHubFileOperations(getGitHubServices(secrets).tokenService, logger);
}

/**
 * Work out what an update to `latestCommit` would replace. Reads only.
 *
 * @returns undefined when GitHub has no library at that commit (`planBlockReplacements`)
 */
export async function planLibraryUpdate(
    project: Project,
    library: InstalledBlockLibrary,
    latestCommit: string,
    ctx: PlanContext,
): Promise<BlockReplacementPlan | undefined> {
    const repo = storefrontRepoOf(project);
    if (!repo) throw new PlainError(plain('This project has no storefront repository on GitHub'));
    const { live, complete } = await readShippedPatches(ctx.logger);
    return planBlockReplacements(
        { ...repo, library, latestCommit, patches: live, patchesComplete: complete },
        storefrontFileOps(ctx),
        ctx.logger,
    );
}

/**
 * Whether a library recorded as up to date has untouched blocks older than its record: updates
 * before EDS-91 moved the record on and replaced nothing.
 *
 * Once an update has brought every block to the recorded commit (`blocksCommit`), this reads nothing.
 * A no is not saved here: the check holds a copy of the project from before a run of GitHub reads, and
 * saving that would undo whatever was saved to the project meanwhile.
 */
export async function hasBlocksLeftBehind(
    project: Project,
    library: InstalledBlockLibrary,
    latestCommit: string,
    ctx: PlanContext,
): Promise<boolean> {
    if (library.blocksCommit === library.commitSha || library.blockIds.length === 0) return false;
    if (!storefrontRepoOf(project)) return false;
    const plan = await planLibraryUpdate(project, library, latestCommit, ctx);
    return (plan?.replaced.length ?? 0) > 0;
}

/**
 * The lines an update shows under its row and gives an agent: how many blocks got their new
 * version, and every block it did not touch, with why. Empty for an update that had neither.
 */
export function describeLibraryUpdate(
    item: { project: { name: string }; library: { name: string } },
    outcome: LibraryUpdateOutcome,
): { applied?: PlainText; leftOut?: PlainText[] } {
    const where = plainLine`${plainName(item.library.name)} in ${plainName(item.project.name)}`;
    const count = outcome.replaced.length;
    const blocks = (n: number): PlainText => (n === 1 ? plain('1 block') : plainLine`${n} blocks`);
    const leftOut: PlainText[] = [];
    if (outcome.left.length > 0) {
        const as = outcome.left.length === 1 ? plain('as it is') : plain('as they are');
        leftOut.push(
            plainLine`${where}: Left ${blocks(outcome.left.length)} ${as}: ${plainList(outcome.left.map(describeLeftBlock))}.`,
        );
    }
    const removed = describeUpdateLeftOut(item, outcome.removedByHand);
    if (removed) leftOut.push(removed);
    return {
        ...(count > 0
            ? { applied: plainLine`${where}: ${blocks(count)} replaced with the new version.` }
            : {}),
        ...(leftOut.length > 0 ? { leftOut } : {}),
    };
}
