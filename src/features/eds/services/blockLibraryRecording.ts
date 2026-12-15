/**
 * What creation and reset record about the block libraries they install (EDS-136).
 *
 * Both paths copy blocks with `installBlockCollections` and must write the same
 * record, so the steps around that call live here once:
 *  - `templateBlockProof` names the template's blocks, so a run may count a block
 *    already in the storefront as a library's only when the template does not ship it;
 *  - `recordsOfInstall` turns the install's result into the records, a library that had
 *    nothing to add included;
 *  - `recordsAfterReinstall` puts a reset's records in place of the project's old ones.
 *
 * In its own module rather than blockCollectionHelpers because many suites mock that
 * one whole.
 *
 * @module features/eds/services/blockLibraryRecording
 */

import type {
    BlockLibraryEntry,
    ExistingBlockProof,
    InstallBlockCollectionResult,
} from './blockCollectionHelpers';
import { blockIdOf } from './blockLibraryRemoval';
import type { GitHubFileOperations } from './github/githubFileOperations';
import { toInstalledBlockLibrary } from './installedBlockLibraryRecord';
import type { InstalledBlockLibrary, LibraryVersionInfo } from '@/types/blockLibraries';
import type { Logger } from '@/types/logger';

/** Two library sources are one repository: GitHub names are case-insensitive. */
function sameSource(
    a: { owner: string; repo: string },
    b: { owner: string; repo: string },
): boolean {
    return (
        a.owner.toLowerCase() === b.owner.toLowerCase() &&
        a.repo.toLowerCase() === b.repo.toLowerCase()
    );
}

/**
 * The template's blocks, read at its default branch, or undefined when they cannot be
 * read. Undefined means the run claims nothing already in the storefront: a block
 * wrongly counted as a library's would be deleted with it. A listing with no files is
 * a repository GitHub could not find (the lister answers an empty list), not a
 * template without blocks.
 *
 * @param template - the storefront's template repository, when it has one
 */
export async function templateBlockProof(
    githubFileOps: Pick<GitHubFileOperations, 'listRepoFiles'>,
    template: { owner?: string; repo?: string },
    logger: Logger,
): Promise<ExistingBlockProof | undefined> {
    const { owner, repo } = template;
    if (!owner || !repo) return undefined;
    let files;
    try {
        files = await githubFileOps.listRepoFiles(owner, repo, 'HEAD');
    } catch (error) {
        logger.warn(
            `[Block Collection] Could not read the template ${owner}/${repo} ` +
                `(${(error as Error).message}); ${NOTHING_ADOPTED}`,
        );
        return undefined;
    }
    if (files.length === 0) {
        logger.warn(
            `[Block Collection] The template ${owner}/${repo} lists no files; ${NOTHING_ADOPTED}`,
        );
        return undefined;
    }
    return { templateBlockIds: new Set(files.flatMap((file) => blockIdOf(file.path) ?? [])) };
}

const NOTHING_ADOPTED = "blocks already in the storefront are not recorded as a library's";

/**
 * Every library a run installed, including one with nothing to add: all of its blocks were
 * already there and none could be proven its copy, or another library supplied them.
 *
 * The installer credits a library only for blocks it can prove are its own. One it
 * credited nothing was left out of the project's record, so the update check offered
 * "install" for it on every run (EDS-51). The update path's own install records such a
 * library at its source's latest commit with no blocks (`versionWithNoBlocks`); creation
 * and reset do the same. No blocks are claimed, so removal still deletes only folders it
 * can prove are the library's.
 */
async function withEveryLibraryRecorded(
    libraries: readonly BlockLibraryEntry[],
    versions: readonly LibraryVersionInfo[],
    githubFileOps: Pick<GitHubFileOperations, 'getLatestCommitSha'>,
    logger: Logger,
): Promise<LibraryVersionInfo[]> {
    const recorded = [...versions];
    for (const lib of libraries) {
        // Matched the way the update check matches a record: by name or by source.
        if (versions.some((v) => v.name === lib.name || sameSource(v.source, lib.source))) continue;
        const { owner, repo, branch } = lib.source;
        const commitSha = await githubFileOps
            .getLatestCommitSha(owner, repo, branch)
            .catch(() => null);
        if (!commitSha) {
            logger.warn(
                `[Block Collection] ${lib.name}: no source commit to record; it may be offered again`,
            );
            continue;
        }
        recorded.push({ name: lib.name, source: lib.source, commitSha, blockIds: [] });
    }
    return recorded;
}

/**
 * The records a successful install leaves: one per library it read, with the blocks it
 * copied or proved its own. A library that could not be read got no blocks and is left
 * unrecorded, so the update check offers it again.
 */
export async function recordsOfInstall(
    libraries: readonly BlockLibraryEntry[],
    result: Pick<InstallBlockCollectionResult, 'libraryVersions' | 'unreadLibraries'>,
    githubFileOps: Pick<GitHubFileOperations, 'getLatestCommitSha'>,
    logger: Logger,
): Promise<InstalledBlockLibrary[]> {
    const unread = result.unreadLibraries ?? [];
    const read = libraries.filter((lib) => !unread.some((u) => sameSource(u.source, lib.source)));
    const versions = await withEveryLibraryRecorded(
        read,
        result.libraryVersions ?? [],
        githubFileOps,
        logger,
    );
    return versions.map((version) => toInstalledBlockLibrary(version));
}

/**
 * The project's records after a reset re-installed `libraries`. Each library the reset
 * installed has its new record, the blocks it copied (EDS-136), so a record an earlier
 * creation retry left empty is filled. A library whose repository could not be read loses
 * its record, matched by repository since two libraries can share a name: the reset took
 * its blocks out and could not put them back, and recorded, the missing folders would read
 * as removed by hand (EDS-85); unrecorded, Check for Updates offers it again. Every other
 * record stays as it was.
 */
export async function recordsAfterReinstall(
    previous: readonly InstalledBlockLibrary[] | undefined,
    libraries: readonly BlockLibraryEntry[],
    result: Pick<InstallBlockCollectionResult, 'success' | 'libraryVersions' | 'unreadLibraries'>,
    githubFileOps: Pick<GitHubFileOperations, 'getLatestCommitSha'>,
    logger: Logger,
): Promise<InstalledBlockLibrary[] | undefined> {
    const unread = result.unreadLibraries ?? [];
    const kept = previous?.filter(
        (record) => !record.source || !unread.some((lib) => sameSource(lib.source, record.source)),
    );
    if (!result.success) return kept;
    const installed = await recordsOfInstall(libraries, result, githubFileOps, logger);
    return installed.length > 0 ? replaceLibraryRecords(kept, installed) : kept;
}

/** The records with each library `installed` names replaced by its new record (by name or source). */
function replaceLibraryRecords(
    previous: readonly InstalledBlockLibrary[] | undefined,
    installed: readonly InstalledBlockLibrary[],
): InstalledBlockLibrary[] {
    const isReplaced = (record: InstalledBlockLibrary): boolean =>
        installed.some(
            // A record from an old project file can lack its source (reset's unread-library filter).
            (next) =>
                next.name === record.name ||
                Boolean(record.source && sameSource(next.source, record.source)),
        );
    return [...(previous ?? []).filter((record) => !isReplaced(record)), ...installed];
}
