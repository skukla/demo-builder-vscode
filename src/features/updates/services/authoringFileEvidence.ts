/**
 * What can prove an entry in a storefront's Universal Editor files is Demo Builder's, read
 * from GitHub only when a template update deletes a file the storefront changed (EDS-71).
 *
 * Two kinds of proof, read lazily and at most once per update:
 *   - `recorded`: the entries an install before EDS-71 recorded adding
 *     (`InstalledBlockLibrary.addedEntries`), with the library's files at the commit it was
 *     installed from.
 *   - `libraries` (EDS-135): the files of every library the storefront may have taken blocks
 *     from, for storefronts made before that record existed. Those are the project's installed
 *     libraries at their recorded commit, and every catalog library (`block-libraries.json`)
 *     not among them at its branch: a project may record none at all (the patch canary's has
 *     no `installedBlockLibraries`), and an older record may leave out the always-included one.
 *
 * Both are evidence only. An entry leaves a file only while it is still deep-equal to the
 * library's own (`blockLibraryRemovalEntries.ts`), so reading more libraries can never take
 * out an SC's edit; it can only explain more of what a library put there.
 *
 * @module features/updates/services/authoringFileEvidence
 */

import { extractErrorMessage } from '@/core/errors';
import { getCatalogBlockLibrarySources } from '@/features/components/services/blockLibraryLoader';
import {
    DEFINITION_FILE,
    FILTERS_FILE,
    MODELS_FILE,
    type AuthoringFileContents,
} from '@/features/eds/services/blockLibraryRemovalEntries';
import type { GitHubFileOperations } from '@/features/eds/services/github/githubFileOperations';
import type { Project } from '@/types/base';
import type { AddedComponentEntries, InstalledBlockLibrary } from '@/types/blockLibraries';
import type { Logger } from '@/types/logger';

export const AUTHORING_FILES: readonly string[] = [DEFINITION_FILE, FILTERS_FILE, MODELS_FILE];

/** What one library recorded adding, with its own files to prove each entry is still its. */
interface RecordedAuthoringEntries {
    ids: AddedComponentEntries;
    /** The library's three files at the commit it was installed from; absent when unreadable. */
    library: AuthoringFileContents;
}

/** The proof a deleted Universal Editor file's differences are Demo Builder's. */
export interface EntryAuthorship {
    /** Every library's record and files. */
    recorded: () => Promise<RecordedAuthoringEntries[]>;
    /** The three files of each library the storefront may have taken blocks from. */
    libraries: () => Promise<AuthoringFileContents[]>;
}

type FileReader = Pick<GitHubFileOperations, 'getFileContent'>;
type WithEntries = InstalledBlockLibrary & { addedEntries: AddedComponentEntries };

/** A library repository at one ref. */
interface LibraryAt {
    owner: string;
    repo: string;
    ref: string;
}

const hasEntries = (library: InstalledBlockLibrary): library is WithEntries =>
    library.addedEntries !== undefined;

/** One library's three files at `ref`; a file that is absent or cannot be read is left out. */
async function libraryFiles(
    { owner, repo, ref }: LibraryAt,
    fileOps: FileReader,
    logger: Logger,
): Promise<AuthoringFileContents> {
    const contents: AuthoringFileContents = {};
    for (const file of AUTHORING_FILES) {
        try {
            contents[file] = (await fileOps.getFileContent(owner, repo, file, ref))?.content;
        } catch (error) {
            logger.warn(
                `[TemplateSync] Could not read ${file} of ${owner}/${repo} at ${ref}: ${extractErrorMessage(error)}`,
            );
        }
    }
    return contents;
}

/** The project's installed libraries at their recorded commit, then each other catalog library at its branch. */
function knownLibraries(project: Project): LibraryAt[] {
    const installed = (project.installedBlockLibraries ?? []).map(
        ({ source, commitSha }): LibraryAt => ({
            owner: source.owner,
            repo: source.repo,
            ref: commitSha,
        }),
    );
    const key = ({ owner, repo }: { owner: string; repo: string }) =>
        `${owner}/${repo}`.toLowerCase();
    const seen = new Set(installed.map(key));
    const catalog = getCatalogBlockLibrarySources()
        .filter((source) => !seen.has(key(source)))
        .map(({ owner, repo, branch }): LibraryAt => ({ owner, repo, ref: branch }));
    return [...installed, ...catalog];
}

/** A read that runs on its first call only. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
    let result: Promise<T> | undefined;
    return () => (result ??= read());
}

/**
 * The proof for a project's storefront. Nothing is read until a deleted file needs it, and
 * each library is read from GitHub at most once at each ref, whichever kind asks first.
 */
export function entryAuthorship(
    project: Project,
    fileOps: FileReader,
    logger: Logger,
): EntryAuthorship {
    const reads = new Map<string, Promise<AuthoringFileContents>>();
    const filesAt = (at: LibraryAt): Promise<AuthoringFileContents> => {
        const key = `${at.owner}/${at.repo}@${at.ref}`.toLowerCase();
        let read = reads.get(key);
        if (!read) reads.set(key, (read = libraryFiles(at, fileOps, logger)));
        return read;
    };
    return {
        recorded: once(() =>
            Promise.all(
                (project.installedBlockLibraries ?? []).filter(hasEntries).map(async (library) => ({
                    ids: library.addedEntries,
                    library: await filesAt({
                        owner: library.source.owner,
                        repo: library.source.repo,
                        ref: library.commitSha,
                    }),
                })),
            ),
        ),
        libraries: once(() => Promise.all(knownLibraries(project).map(filesAt))),
    };
}
