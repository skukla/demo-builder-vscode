/**
 * Block Collection Helpers
 *
 * Copies custom EDS block directories from a configurable source repository
 * into the user's GitHub repository, in a single atomic commit using the Git
 * Tree API.
 *
 * The source repository is configured in block-libraries.json
 * (e.g., libraries[].source with owner/repo/branch).
 *
 * Block discovery is fully dynamic: the extension scans the source repo's
 * blocks/ directory and installs whatever it finds. The DA.live block list is
 * built from the storefront's code and pages (`blockLibrary/`), so the install
 * copies block folders and nothing else. It no longer adds entries to the
 * storefront's Universal Editor files (`component-definition.json`,
 * `component-filters.json`, `component-models.json`; EDS-71): Adobe deleted
 * them from its templates and nothing reads them.
 *
 * A block folder the library copied before and the SC has since deleted is left
 * out, not put back (the record and its reasoning: addedEntriesRecord.ts).
 *
 * @module features/eds/services/blockCollectionHelpers
 */

import {
    claimMissingBlockFolder,
    createEntryTracker,
    type EntryOrigin,
    type EntryTracker,
    type RemovedByHandEntry,
} from './addedEntriesRecord';
import { blockIdOf, isAsInstalled, pathsOfBlock } from './blockLibraryRemoval';
import type { GitHubFileOperations } from './github/githubFileOperations';
import { libraryFileEntry } from './libraryFileEntry';
import type { GitHubTreeInput } from './types';
import { refOfSource } from '@/core/releases/componentRelease';
import { plain } from '@/core/utils/plainText';
import type { LibraryVersionInfo } from '@/types/blockLibraries';
import type { AddonSource } from '@/types/demoPackages';
import type { Logger } from '@/types/logger';

export interface InstallBlockCollectionResult {
    success: boolean;
    blocksCount: number;
    blockIds: string[];
    error?: string;
    /** Per-library tracking data (source commit SHA + block IDs) for version tracking */
    libraryVersions?: LibraryVersionInfo[];
    /** Block folders left out because the SC had deleted them (EDS-36). */
    removedByHand?: RemovedByHandEntry[];
    /** Libraries whose repository could not be read: their blocks are missing, nobody else's (EDS-85). */
    unreadLibraries?: UnreadLibrary[];
}

/** A library whose repository could not be read, and what GitHub answered. */
export interface UnreadLibrary {
    name: string;
    source: AddonSource;
    cause: unknown;
}

/** Entry for a block library source (used by installBlockCollections) */
export interface BlockLibraryEntry {
    source: AddonSource;
    name: string;
    /**
     * The block folders this library copied on earlier runs
     * (`installedBlockLibraries[].blockIds`). One in here whose folder is gone
     * now was removed by hand: its files are not put back.
     */
    blockIds?: string[];
}

/**
 * What lets a run count a block folder already in the storefront as a library's
 * (EDS-136). A creation that stopped after the block copy and ran again found
 * every block already there and recorded none, so the library could not be
 * removed later. A folder already there is the library's when its files are
 * byte-identical to the library's copy (same paths, same git blob shas): the
 * positive proof `blockLibraryRemoval.ts` needs before it deletes anything.
 *
 * Without it, nothing already there is claimed: the run cannot tell the
 * template's blocks from a library's.
 */
export interface ExistingBlockProof {
    /** The blocks the storefront's template ships: never a library's, whatever their files. */
    templateBlockIds: ReadonlySet<string>;
}

/** One library's blocks this run copies: its source and the files. */
interface LibraryBlockData {
    source: AddonSource;
    files: Array<{ path: string; sha: string }>;
}

/** Result of discovering + cross-library-deduplicating one library's blocks */
interface LibraryDiscoveryResult {
    /** Total blocks discovered in this library's source (before dedup) */
    discoveredCount: number;
    /** Blocks unique to this library (not seen in a prior library / destination) */
    uniqueBlockIds: string[];
    /** Blocks already in the storefront, byte-identical to this library's copy (EDS-136) */
    adoptedBlockIds: string[];
    /** Files belonging only to the unique blocks */
    files: Array<{ path: string; sha: string }>;
    /** Source repo commit SHA (for version tracking) */
    sourceCommitSha: string;
    /** The release it was read at, for a repository that ships by release. */
    version?: string;
}

/** What discovery carries from one library to the next within a run. */
interface DiscoveryState {
    /** Block folders already claimed: in the storefront, or by an earlier library */
    seenBlocks: Set<string>;
    /** Every block this run copies, across libraries */
    allBlockIds: string[];
    tracker: EntryTracker;
    /** Every block a library of this run has listed: the first to list one decides it */
    listed: Set<string>;
    /** The storefront's files (path to blob sha) and template blocks, when a run may claim them */
    existing?: ExistingBlocks;
}

interface ExistingBlocks extends ExistingBlockProof {
    storefrontShas: Map<string, string>;
}

/**
 * Whether a block folder already in the storefront is this library's copy: not the
 * template's, not listed first by an earlier library (the copy's first-seen-wins
 * rule), and holding exactly the library's files.
 */
function isLibrarysCopy(
    state: DiscoveryState,
    blockId: string,
    librarySourceShas: Map<string, string>,
): boolean {
    const { existing, listed } = state;
    if (!existing || existing.templateBlockIds.has(blockId) || listed.has(blockId)) return false;
    const inStorefront = pathsOfBlock(existing.storefrontShas, blockId);
    const library = new Map(
        [...pathsOfBlock(librarySourceShas, blockId)].map(([path, sha]) => [path, [sha]]),
    );
    return isAsInstalled(inStorefront, library);
}

/**
 * Discover the blocks in a single library's source repo and deduplicate them
 * against blocks already seen (first-seen-wins). Mutates `seenBlocks` and
 * `allBlockIds` to record newly-claimed block IDs. A block the library copied
 * before whose folder is gone is claimed but not copied (removed by hand).
 */
async function discoverAndDeduplicateLibraryBlocks(
    githubFileOps: GitHubFileOperations,
    lib: BlockLibraryEntry,
    state: DiscoveryState,
): Promise<LibraryDiscoveryResult> {
    const { seenBlocks, allBlockIds, tracker, listed } = state;
    // A library in a repository the builder owns is read at its newest release.
    const { ref, version } = await refOfSource(lib.source);
    const sourceFiles = await githubFileOps.listRepoFiles(lib.source.owner, lib.source.repo, ref);

    // Capture source repo commit SHA for version tracking
    const sourceCommitSha = version
        ? await githubFileOps.getRefCommit(lib.source.owner, lib.source.repo, ref)
        : (await githubFileOps.getBranchInfo(lib.source.owner, lib.source.repo, ref)).commitSha;

    // Discover block IDs under blocks/
    const discoveredBlocks = new Set<string>();
    for (const entry of sourceFiles) {
        const blockId = blockIdOf(entry.path);
        if (blockId) discoveredBlocks.add(blockId);
    }

    // Determine which blocks are new (not seen in a prior library). Claim a
    // removed-by-hand block too, so a later library does not copy it back either.
    const uniqueBlockIds: string[] = [];
    const adoptedBlockIds: string[] = [];
    const sourceShas = new Map(sourceFiles.map((entry) => [entry.path, entry.sha]));
    for (const blockId of [...discoveredBlocks].sort()) {
        const seen = seenBlocks.has(blockId);
        if (seen && isLibrarysCopy(state, blockId, sourceShas)) adoptedBlockIds.push(blockId);
        listed.add(blockId);
        if (seen) continue;
        seenBlocks.add(blockId);
        if (!claimMissingBlockFolder(tracker, toOrigin(lib), blockId)) continue;
        uniqueBlockIds.push(blockId);
        allBlockIds.push(blockId);
    }

    // Collect files only for unique blocks
    const uniqueBlockIdSet = new Set(uniqueBlockIds);
    const blockFiles = sourceFiles.filter((entry) => uniqueBlockIdSet.has(blockIdOf(entry.path) ?? ''));

    return {
        discoveredCount: discoveredBlocks.size,
        uniqueBlockIds,
        adoptedBlockIds,
        files: blockFiles.map(f => ({ path: f.path, sha: f.sha })),
        sourceCommitSha,
        ...(version ? { version } : {}),
    };
}

/**
 * Install blocks from multiple libraries into the user's repo in a single atomic commit.
 *
 * Deduplicates blocks across all libraries (first source wins for overlapping block IDs)
 * and creates one commit holding their block folders. A library whose repository cannot be read
 * is left out and named in `unreadLibraries`; the others go in. It fails when none could be read.
 *
 * @param libraries - Array of library entries (source + name), processed in order
 * @param additionalTreeEntries - Extra tree entries to include in the same atomic commit
 *   (e.g. inspector tagging files). Keeps the repo history clean by combining
 *   related setup files into a single commit.
 */
export async function installBlockCollections(
    githubFileOps: GitHubFileOperations,
    destOwner: string,
    destRepo: string,
    libraries: BlockLibraryEntry[],
    logger: Logger,
    additionalTreeEntries?: GitHubTreeInput[],
    existingProof?: ExistingBlockProof,
): Promise<InstallBlockCollectionResult> {
    if (libraries.length === 0) {
        return { success: true, blocksCount: 0, blockIds: [], libraryVersions: [] };
    }

    const unreadLibraries: UnreadLibrary[] = [];
    const unread = (): Pick<InstallBlockCollectionResult, 'unreadLibraries'> =>
        unreadLibraries.length > 0 ? { unreadLibraries } : {};
    try {
        const seenBlocks = new Set<string>();
        const allBlockIds: string[] = [];
        const tracker = createEntryTracker();
        const listed = new Set<string>();

        // Discover blocks already in the destination repo (from template reset)
        // so library installation only ADDS new blocks, never overwrites template blocks
        const destFiles = await githubFileOps.listRepoFiles(destOwner, destRepo, 'main');
        for (const entry of destFiles) {
            const blockId = blockIdOf(entry.path);
            if (blockId) seenBlocks.add(blockId);
        }
        const existing = existingProof && {
            ...existingProof,
            storefrontShas: new Map(destFiles.map((entry) => [entry.path, entry.sha])),
        };
        if (seenBlocks.size > 0) {
            logger.info(`[Block Collection] Destination repo has ${seenBlocks.size} existing blocks — these will be preserved`);
        }

        // Per-library: track which blocks are unique to this library and their files
        const libraryBlockFiles: LibraryBlockData[] = [];

        // Per-library: track source commit SHA for version tracking
        const libraryVersions: LibraryVersionInfo[] = [];

        // Total blocks discovered across all source libraries (before destination dedup).
        // Used to distinguish "source was empty" from "all blocks already present".
        let totalDiscovered = 0;

        // 1. Discover blocks from each library, dedup across libraries
        for (const lib of libraries) {
            let discovered: LibraryDiscoveryResult;
            try {
                discovered = await discoverAndDeduplicateLibraryBlocks(
                    githubFileOps, lib, { seenBlocks, allBlockIds, tracker, listed, existing },
                );
            } catch (error) {
                logger.warn(
                    `[Block Collection] ${lib.name} (${lib.source.owner}/${lib.source.repo}) could not be read, ` +
                        `so its blocks are left out: ${(error as Error).message}`,
                );
                unreadLibraries.push({ name: lib.name, source: lib.source, cause: error });
                continue;
            }

            totalDiscovered += discovered.discoveredCount;

            if (discovered.uniqueBlockIds.length > 0) {
                libraryBlockFiles.push({ source: lib.source, files: discovered.files });
            }
            const owned = [...discovered.uniqueBlockIds, ...discovered.adoptedBlockIds].sort();
            if (owned.length > 0) {
                // Version info for this library: the blocks it copied and the ones it already had
                libraryVersions.push({
                    source: lib.source,
                    name: lib.name,
                    commitSha: discovered.sourceCommitSha,
                    ...(discovered.version ? { version: discovered.version } : {}),
                    blockIds: owned,
                });
            }
            logAdopted(logger, lib.name, discovered.adoptedBlockIds);

            const skippedCount = discovered.discoveredCount - owned.length;
            if (skippedCount > 0) {
                logger.info(`[Block Collection] ${lib.name}: skipped ${skippedCount} duplicate blocks`);
            }
        }

        if (unreadLibraries.length === libraries.length) throw unreadLibraries[0].cause;
        const readCount = libraries.length - unreadLibraries.length;

        const sortedBlockIds = allBlockIds.sort();

        if (sortedBlockIds.length === 0) {
            if (totalDiscovered > 0) {
                // Every block from every source library is already in the destination
                // repo (added by the template), or was removed by hand there. Nothing
                // to copy — this is a success.
                logger.info(`[Block Collection] All ${totalDiscovered} blocks already present in destination or removed by hand — nothing to add`);
                logRemovedByHand(logger, tracker.removedByHand);
                return {
                    success: true, blocksCount: 0, blockIds: [], libraryVersions,
                    removedByHand: tracker.removedByHand, ...unread(),
                };
            }
            logger.warn('[Block Collection] No blocks found in source libraries');
            return { success: false, blocksCount: 0, blockIds: [], error: plain('No blocks found in source libraries'), ...unread() };
        }

        // 2. Fetch file content for all unique block files
        const treeEntries: GitHubTreeInput[] = [];

        for (const libData of libraryBlockFiles) {
            for (const file of libData.files) {
                treeEntries.push(await libraryFileEntry(githubFileOps, libData.source, { destOwner, destRepo }, file));
            }
        }

        // 3. Append any additional tree entries (e.g. inspector tagging files)
        if (additionalTreeEntries && additionalTreeEntries.length > 0) {
            treeEntries.push(...additionalTreeEntries);
        }

        // 4. Create a single atomic commit.
        //
        // Through `commitTreeToBranch`, which re-bases if `main` moves while this
        // runs. This is ADDITIVE — it must never move the branch to a commit that
        // is not a descendant of what is there now. Doing that by hand here, with
        // a forced ref update, is what silently reverted a colleague's work
        // (2026-08-18); the sequence is several API round-trips and a push landing
        // inside it used to lose.
        const commitMsg = libraries.length === 1
            ? `chore: add ${libraries[0].name} (${sortedBlockIds.length} blocks)`
            : `chore: add blocks from ${readCount} ${readCount === 1 ? 'library' : 'libraries'} (${sortedBlockIds.length} blocks)`;
        await githubFileOps.commitTreeToBranch(destOwner, destRepo, 'main', treeEntries, commitMsg);

        logger.info(`[Block Collection] Installed ${sortedBlockIds.length} blocks from ${readCount} ${readCount === 1 ? 'library' : 'libraries'}`);

        const { removedByHand } = tracker;
        logRemovedByHand(logger, removedByHand);

        return {
            success: true,
            blocksCount: sortedBlockIds.length,
            blockIds: sortedBlockIds,
            libraryVersions,
            removedByHand,
            ...unread(),
        };
    } catch (error) {
        return {
            success: false,
            blocksCount: 0,
            blockIds: [],
            error: (error as Error).message,
            ...unread(),
        };
    }
}

/** The library as discovery sees it: its name and the folders it copied on earlier runs. */
function toOrigin(lib: BlockLibraryEntry): EntryOrigin {
    return { name: lib.name, blockIds: lib.blockIds };
}

/** One log line naming the blocks already there that a library's record now holds. */
function logAdopted(logger: Logger, libraryName: string, blockIds: string[]): void {
    if (blockIds.length === 0) return;
    logger.info(
        `[Block Collection] ${libraryName}: ${blockIds.length} block(s) already in the storefront ` +
            `match the library's copy and are recorded as its own: ${blockIds.join(', ')}`,
    );
}

/** One log line naming what the run left out, when it left anything out. */
function logRemovedByHand(logger: Logger, removedByHand: RemovedByHandEntry[]): void {
    if (removedByHand.length === 0) return;
    logger.info(`[Block Collection] Left out ${removedByHand.length} removed by hand: ${removedByHand.map((e) => `${e.id} (${e.file})`).join(', ')}`);
}
