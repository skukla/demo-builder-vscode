/**
 * A block library update for one project: which blocks it would replace, and the words for what it
 * did (EDS-91). The update check and the apply read the same plan, so a library is offered for a
 * block only when applying it would replace that block.
 *
 * A brand's own files (its theme, scripts and data) are in the repository of its block library, so
 * they come with that library's update and by the same rule (EDS-113).
 * `tests/templates/brand-assets-library.test.ts` holds every brand to that.
 *
 * @module features/updates/services/blockLibraryPlan
 */

import type * as vscode from 'vscode';
import { COMPONENT_IDS } from '@/core/constants';
import { plain, PlainError, plainLine, plainList, type PlainText } from '@/core/utils/plainText';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import {
    describeEntriesRemovedByHand,
    type RemovedByHandEntry,
} from '@/features/eds/services/addedEntriesRecord';
import { describeLeftBlock, type LeftBlock } from '@/features/eds/services/blockLibraryRemoval';
import {
    planBlockReplacements,
    type BlockReplacementPlan,
} from '@/features/eds/services/blockLibraryReplace';
import { GitHubFileOperations } from '@/features/eds/services/github/githubFileOperations';
import { readShippedPatches } from '@/features/eds/services/patches/shippedPatchLedger';
import { resolveStorefrontConfig } from '@/features/eds/services/reset/edsResetParams';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { AddonSource, BrandAssetsConfig } from '@/types/demoPackages';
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
    /** The brand's files that were replaced or added, by their path in the storefront. */
    files: string[];
    /** The brand's files left as they are. */
    leftFiles: LeftBlock[];
}

/** An update that wrote nothing. */
export const NOTHING_UPDATED: LibraryUpdateOutcome = { removedByHand: [], replaced: [], left: [], files: [], leftFiles: [] };

/** Whether two sources are the same GitHub repository. */
export function sameRepo(a: AddonSource, b: { owner?: string; repo?: string }): boolean {
    return (
        a.owner.toLowerCase() === b.owner?.toLowerCase() &&
        a.repo.toLowerCase() === b.repo?.toLowerCase()
    );
}

/**
 * The project's brand files, when this library's repository is the brand's. None for an imported
 * project: its code is the sender's, and its reset puts no brand file in either (`forImportedProject`).
 */
export function brandFilesOf(
    project: Project,
    library: Pick<InstalledBlockLibrary, 'source'>,
): BrandAssetsConfig | undefined {
    if (project.importedFrom?.commit) return undefined;
    const { brandAssets } = resolveStorefrontConfig(project);
    return brandAssets && sameRepo(brandAssets.source, library.source) ? brandAssets : undefined;
}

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
        {
            ...repo, library, latestCommit, patches: live, patchesComplete: complete,
            brand: brandFilesOf(project, library),
        },
        storefrontFileOps(ctx),
        ctx.logger,
    );
}

/**
 * Whether a library recorded as up to date has something to bring to its record: untouched blocks,
 * since updates before EDS-91 moved the record on and replaced nothing, or a brand's file.
 *
 * Once an update has brought every block to the recorded commit (`blocksCommit`), the blocks are not
 * read again, and a library with no brand files reads nothing. Brand files have no such record, so
 * they are compared each time: one that creation failed to copy is then offered too.
 * A no is not saved here: the check holds a copy of the project from before a run of GitHub reads, and
 * saving that would undo whatever was saved to the project meanwhile.
 */
export async function hasBlocksLeftBehind(
    project: Project,
    library: InstalledBlockLibrary,
    latestCommit: string,
    ctx: PlanContext,
): Promise<boolean> {
    const blockIds = library.blocksCommit === library.commitSha ? [] : library.blockIds;
    if (blockIds.length === 0 && !brandFilesOf(project, library)) return false;
    if (!storefrontRepoOf(project)) return false;
    const plan = await planLibraryUpdate(project, { ...library, blockIds }, latestCommit, ctx);
    return plan !== undefined && plan.replaced.length + plan.files.length > 0;
}

/** "5 blocks and 2 files", naming only what there is. */
export function countUpdated({ replaced, files }: Pick<LibraryUpdateOutcome, 'replaced' | 'files'>): PlainText {
    const blocks = replaced.length === 1 ? plain('1 block') : plainLine`${replaced.length} blocks`;
    const some = files.length === 1 ? plain('1 file') : plainLine`${files.length} files`;
    if (files.length === 0) return blocks;
    return replaced.length === 0 ? some : plainLine`${blocks} and ${some}`;
}

/**
 * The lines an update shows under its row and gives an agent: how many blocks and files it brought
 * up to date, and everything it did not touch, with why. Empty for an update that had none of these.
 *
 * The files it brought are named only in `detail`, for an agent: under the row they were a run of
 * paths that said nothing a count did not (owner's walk, 2026-12-05). A block or file left is still
 * named on screen, since the SC may want to look at it.
 *
 * @param lead - which library in which project, where the lines are not read under the library's
 * own row (an agent's call over several libraries); none under its row, which names it already
 */
export function describeLibraryUpdate(
    outcome: LibraryUpdateOutcome,
    lead?: PlainText,
): { applied?: PlainText[]; leftOut?: PlainText[]; detail?: string } {
    const led = (line: PlainText): PlainText => (lead ? plainLine`${lead}: ${line}` : line);
    const { replaced, files, left, leftFiles } = outcome;
    const applied: PlainText[] = [];
    if (replaced.length + files.length > 0) {
        applied.push(led(plainLine`${countUpdated({ replaced, files })} brought up to date.`));
    }
    const leftOut: PlainText[] = [];
    const leave = (count: PlainText, each: LeftBlock[]): void => {
        if (each.length === 0) return;
        const as = each.length === 1 ? plain('as it is') : plain('as they are');
        leftOut.push(led(plainLine`Left ${count} ${as}: ${plainList(each.map(describeLeftBlock))}.`));
    };
    leave(countUpdated({ replaced: left.map(({ id }) => id), files: [] }), left);
    leave(countUpdated({ replaced: [], files: leftFiles.map(({ id }) => id) }), leftFiles);
    const removed = describeEntriesRemovedByHand(outcome.removedByHand);
    if (removed) leftOut.push(led(removed));
    let detail: string | undefined;
    if (files.length > 0) {
        detail = `${lead ? `${lead}: ` : ''}files brought up to date: ${files.join(', ')}`;
    }
    return {
        ...(applied.length > 0 ? { applied } : {}),
        ...(leftOut.length > 0 ? { leftOut } : {}),
        ...(detail ? { detail } : {}),
    };
}
