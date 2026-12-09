/**
 * Shared update-apply core — `UpdateContext`, the commit-sha rollback helper,
 * and the snapshot/marker-bearing block-library apply logic, used by
 * `services/updateApplyService.ts` (the one apply, since PL-80 deleted the
 * picker's own in `commands/updateExecutor.ts`). It moved out of that commands
 * module on 2026-08-14, when the apply service had to import from it.
 */

import type * as vscode from 'vscode';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { PlainError, plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { RunnerResult } from '@/features/app-builder/services/appBuilderComponentRunner';
import {
    installBlockCollections,
    type BlockLibraryEntry,
    type InstallBlockCollectionResult,
    type UnreadLibrary,
} from '@/features/eds/services/blockCollectionHelpers';
import {
    isStillAsRead,
    libraryUpdateTitle,
    type BlockReplacementPlan,
} from '@/features/eds/services/blockLibraryReplace';
import { libraryFileEntry } from '@/features/eds/services/libraryFileEntry';
import type { GitHubApiError } from '@/features/eds/services/types';
import {
    countUpdated,
    NOTHING_UPDATED,
    planLibraryUpdate,
    storefrontFileOps,
    storefrontRepoOf,
    type LibraryUpdateOutcome,
} from '@/features/updates/services/blockLibraryPlan';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';
import type { OperationPosition } from '@/types/webviewPayloads';

/**
 * The pair update the integrations card's Update button runs, for any project:
 * guards, then the integration and its systems with newer code, systems first.
 * Bound at the boundary that has a handler context
 * (`updateIntegrationPairFor`, dashboard/handlers/integrationUpdateHandlers).
 */
export type IntegrationPairUpdater = (
    project: Project,
    componentId: string,
    report: (message: string, subMessage?: string, position?: OperationPosition) => void,
) => Promise<RunnerResult>;

/**
 * Context passed from the Check Updates command (or the headless apply
 * service) to the update apply functions.
 */
export interface UpdateContext {
    secrets: vscode.SecretStorage;
    extensionPath: string;
    /**
     * Narrowed to the methods the update pipeline actually calls (updateCore's
     * saveProject, adobeMcpUpdateCore's saveProjectConfigOnly). This also lets the MCP applyUpdatesTool pass its
     * HandlerContext stateManager (typed via the @/types/state INTERFACE, not
     * the class) without a widening cast.
     */
    stateManager: Pick<StateManager, 'saveProject' | 'saveProjectConfigOnly'>;
    logger: Logger;
    /** ADR-015: the shell executor, supplied by whichever boundary builds this. */
    commandManager: CommandExecutor;
    /**
     * Runs an integration pair update (AB-73). Optional: a boundary that cannot
     * run App Builder deploys leaves it out, and an integration update then
     * reports "not available here" rather than pretending.
     */
    updateIntegrationPair?: IntegrationPairUpdater;
    /**
     * Rebuilds and publishes the DA.live block list after an install added blocks, so they
     * reach the picker (EDS-116): Configure's refresh, supplied by the boundary. Answers a
     * line when it could not. Optional: without it the list waits for Refresh Blocks.
     */
    refreshBlockList?: (project: Project, addedBlockIds: string[]) => Promise<PlainText | undefined>;
}

/**
 * The fields of a block-library update the core needs: the same fields as an entry of
 * `UpdateSelections['blockLibrary']` (updateSelections.ts).
 */
export interface BlockLibraryUpdateTarget {
    project: Project;
    library: InstalledBlockLibrary;
    latestCommit: string;
    /** The release it moves to, for a repository that ships by release. */
    version?: string;
}

/**
 * Mutate a commitSha, save, and rollback on failure.
 * Prevents in-memory state poisoning when save throws.
 */
export async function updateCommitShaWithRollback(
    target: { commitSha: string } | undefined,
    newSha: string,
    save: () => Promise<void>,
): Promise<void> {
    if (!target) return;
    const original = target.commitSha;
    target.commitSha = newSha;
    try {
        await save();
    } catch (error) {
        target.commitSha = original;
        throw error;
    }
}

/**
 * The project's record of the library an update targets, or undefined (after a
 * warning) when the project no longer lists it. Both apply paths open with
 * this: the UI one before it prompts, so a library the project has dropped
 * never asks a question, and the resolved one before it writes.
 */
export function findInstalledLibrary(
    item: BlockLibraryUpdateTarget,
    ctx: Pick<UpdateContext, 'logger'>,
): InstalledBlockLibrary | undefined {
    const lib = item.project.installedBlockLibraries?.find((l) => l.name === item.library.name);
    if (!lib) {
        ctx.logger.warn(
            `[Updates] Block library "${item.library.name}" not in installedBlockLibraries; skipping`,
        );
    }
    return lib;
}

/**
 * Apply a block library update with the sync behavior ALREADY resolved to a
 * concrete action ('enabled' | 'disabled') — no 'ask', no modal:
 * `updateApplyService` resolves that for both surfaces.
 *
 * Returns what it replaced, and what it left: folders the SC had removed by
 * hand (EDS-36), and blocks and brand files they changed (EDS-91, EDS-113).
 */
export async function applyBlockLibraryUpdateResolved(
    item: BlockLibraryUpdateTarget,
    effectiveBehavior: 'enabled' | 'disabled',
    ctx: UpdateContext,
): Promise<LibraryUpdateOutcome> {
    const lib = findInstalledLibrary(item, ctx);
    if (!lib) return NOTHING_UPDATED;

    if (effectiveBehavior === 'disabled') {
        await applyDisabledMarker(lib, item.latestCommit, item.project, ctx);
        ctx.logger.info(
            `[Updates] Sync disabled — recorded marker for "${item.library.name}" at ${item.latestCommit.substring(0, 7)}`,
        );
        return NOTHING_UPDATED;
    }

    // effectiveBehavior === 'enabled'
    const { plan, result } = await bringBlocksToLatest(item, lib, ctx);
    // Saved by the commit-sha save just below. Set first: the block folders are
    // in the repository now, whether or not that save succeeds. The entries an
    // older install recorded (`addedEntries`) stay as they are: an update adds
    // nothing to the Universal Editor files (EDS-71), and removal still needs them.
    const version = result.libraryVersions?.[0];
    // A block this update copied is the library's from now on, so deleting its
    // folder later stays deleted too.
    lib.blockIds = [...new Set([...lib.blockIds, ...(version?.blockIds ?? [])])];
    if (item.version) lib.version = item.version;
    // Every block is at the new commit or known to be the SC's. One that could not be
    // compared is neither, so the next check compares again.
    if (plan.left.every((block) => block.reason !== 'unverified')) lib.blocksCommit = item.latestCommit;
    await updateCommitShaWithRollback(lib, item.latestCommit, () =>
        ctx.stateManager.saveProject(item.project),
    );
    if (lib.syncDisabledMarker) {
        delete lib.syncDisabledMarker;
        await ctx.stateManager.saveProject(item.project);
    }
    ctx.logger.info(
        `[Updates] Updated block library "${item.library.name}" in ${item.project.name}`,
    );
    const { replaced, left, files, leftFiles } = plan;
    return { removedByHand: result.removedByHand ?? [], replaced, left, files, leftFiles };
}

/**
 * Bring the library's blocks in the storefront to the new commit: the untouched blocks it already
 * has, and the brand's own files, get their new version (`blockLibraryReplace.ts`), in a commit of
 * their own that can be reverted, then the blocks it never had are added by the installer.
 *
 * In that order: a failed install leaves the record as it was, and the next try finds the replaced
 * blocks already at the new version.
 */
async function bringBlocksToLatest(
    item: BlockLibraryUpdateTarget,
    lib: InstalledBlockLibrary,
    ctx: UpdateContext,
): Promise<{ plan: BlockReplacementPlan; result: InstallBlockCollectionResult }> {
    const repo = requireStorefrontRepo(item.project);
    const ops = storefrontFileOps(ctx);
    const plan = await planLibraryUpdate(item.project, lib, item.latestCommit, ctx);
    if (!plan) throw new PlainError(libraryGone(lib.source));
    const hasWrites = plan.replaced.length + plan.files.length > 0;
    const updated = countUpdated(plan);
    if (hasWrites) {
        const copied = await Promise.all(plan.copies.map((file) => libraryFileEntry(ops, lib.source, repo, file)));
        await ops.commitTreeToBranch(
            repo.destOwner, repo.destRepo, 'main', [...plan.entries, ...copied],
            `${libraryUpdateTitle(lib.name)}${updated})`,
            // Asked of the very commit this one is built on, so no edit can land in between.
            async (commit) => {
                if (await isStillAsRead(repo, plan, ops, commit)) return;
                throw new PlainError(plain('The storefront changed during the update, so nothing was changed. Try again.'));
            },
        );
    }
    try {
        return { plan, result: await installBlockLibraryFiles(item, ctx) };
    } catch (error) {
        if (!hasWrites) throw error;
        throw new PlainError(
            plainLine`Brought ${updated} up to date, but could not add the library's new blocks. Try again to add them.`,
            (error as Error).message,
        );
    }
}

async function applyDisabledMarker(
    lib: InstalledBlockLibrary,
    upstreamSha: string,
    // The FULL project, because saveProject persists whatever it is handed —
    // an under-declared `{ name; path }` here plus the old `as never` would
    // have let a future caller legally persist a gutted manifest.
    project: Project,
    ctx: UpdateContext,
): Promise<void> {
    const previous = lib.syncDisabledMarker;
    lib.syncDisabledMarker = {
        upstreamSha,
        lastCheckedAt: new Date().toISOString(),
    };
    try {
        await ctx.stateManager.saveProject(project);
    } catch (err) {
        // Restore previous state to avoid poisoning in-memory.
        if (previous) {
            lib.syncDisabledMarker = previous;
        } else {
            delete lib.syncDisabledMarker;
        }
        throw err;
    }
}

/** The storefront repository an update writes to. */
function requireStorefrontRepo(project: Project): { destOwner: string; destRepo: string } {
    const repo = storefrontRepoOf(project);
    if (!repo) throw new PlainError(plain('Cannot re-install block library: storefront has no GitHub repo'));
    return repo;
}

/**
 * Why a library could not be read. GitHub answers 404 for a repository that is gone, for a private
 * one the account can't see and for a missing branch, so the sentence covers all three (EDS-85). It follows the
 * library's name wherever it is shown; any other failure keeps its own words.
 */
function unreadLibraryError({ source, cause }: UnreadLibrary): unknown {
    if ((cause as GitHubApiError).status !== 404) return cause;
    return new PlainError(libraryGone(source), (cause as Error).message);
}

function libraryGone({ owner, repo, branch }: UnreadLibrary['source']): PlainText {
    return plainLine`Its GitHub repository, ${plainName(`${owner}/${repo}`)}, can't be found, or has no ${plainName(branch)} branch. Remove the library from this project in Configure, or get access to the repository.`;
}

/**
 * Copy one library's blocks into the project's storefront repository — the ONE
 * place the update pipeline calls the block installer. An update re-runs it for
 * a library already recorded; an install (EDS-28, `blockLibraryInstall.ts`)
 * runs it for a library that is selected but not yet in the storefront, and
 * reads the result to write the record.
 *
 * The installer only ADDS: a block folder that already exists in the storefront
 * is left exactly as it is (`installBlockCollections` seeds its seen-set from
 * the destination's `blocks/`), and one this library copied before that is gone
 * now was deleted by hand and is not copied back.
 */
export async function installBlockLibraryFiles(
    item: { project: Project; library: BlockLibraryEntry },
    ctx: UpdateContext,
): Promise<InstallBlockCollectionResult> {
    const { destOwner, destRepo } = requireStorefrontRepo(item.project);
    const fileOps = storefrontFileOps(ctx);

    // The block folders this library copied before, so one the SC has since
    // deleted is left out rather than put back (EDS-36). None for a first install.
    const recorded = item.project.installedBlockLibraries?.find(
        (l) => l.name === item.library.name,
    );
    const result = await installBlockCollections(
        fileOps,
        destOwner,
        destRepo,
        [{
            source: item.library.source,
            name: item.library.name,
            ...(recorded ? { blockIds: recorded.blockIds } : {}),
        }],
        ctx.logger,
    );
    const [unread] = result.unreadLibraries ?? [];
    if (unread) throw unreadLibraryError(unread);
    if (!result.success) {
        throw new Error(result.error ?? 'Block library re-install failed');
    }
    return result;
}
